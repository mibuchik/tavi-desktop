import { createHash } from "node:crypto"
import { componentPath, declarations } from "./configuration.js"
import type { Components } from "./configuration.js"
import { validReadPath } from "./reader.js"
import type { PluginFile } from "./types.js"
import {
  check, label, maxFileBytes, maxFiles, promptName, record, safeFile, safeName, safeSegment, safeText,
} from "./validation.js"

interface PlannedFile {
  path: string
  input: { source: string } | { content: string }
}

const supportLimit = 160
const docs = new Set(["assets", "docs", "examples", "references", "resources", "rules", "templates"])
const omittedScripts = "Bundled scripts are excluded. Some workflows may require separate setup."
const omittedNames = "Files with unsupported names or formats were skipped. Check the original plugin for additional resources."
const omittedDocs = "Some supporting documents were omitted to keep the preview bounded. Refer to the original plugin for full documentation."

function append(folder: string, file: string) {
  return folder ? folder + "/" + file : file
}

function base(path: string) {
  return path.slice(path.lastIndexOf("/") + 1)
}

/** Only pass display metadata on to a client. Headers never grant tools, hooks, shell access or a model choice. */
function markdown(path: string, raw: string, warnings: Set<string>): string | undefined {
  let text = raw.replace(/\r\n?/g, "\n")
  const primary = !path.startsWith("skills/") || path.endsWith("/SKILL.md")
  if (primary && text.startsWith("---\n")) {
    const end = text.indexOf("\n---\n", 3)
    if (end < 0) {
      warnings.add("A component with incomplete Markdown frontmatter was skipped.")
      return
    }
    const header = text.slice(4, end)
    if (/^(?:hooks|tools|allowed-tools|model|agent|context|permissionMode|mcpServers)\s*:/im.test(header)) {
      warnings.add("Vendor-specific permissions, hooks and model settings in Markdown are ignored.")
    }
    const description = label(/^description:[ \t]*(.+)$/im.exec(header)?.[1]?.replace(/^["']|["']$/g, ""), 1024)
    const name = path.endsWith("/SKILL.md") ? path.split("/")[1] : base(path).slice(0, -3)
    const metadata = description && !/^[>|][+-]?$/.test(description) ? "\ndescription: " + JSON.stringify(description) : ""
    text = "---\nname: " + name + metadata + "\n---\n" + text.slice(end + 5)
  }
  if (/!\s*`|```!/.test(text)) {
    warnings.add("Inline shell expressions are shown as text. They do not run when the prompt is loaded.")
    text = text.replace(/```!/g, "```text").replace(/!\s*(?=`)/g, "[manual] ")
  }
  if (!safeText(text) || !text.trim()) {
    warnings.add("A file contained control characters, possible credentials or empty content and was excluded.")
    return
  }
  check(Buffer.byteLength(text) <= maxFileBytes, "Plugin Markdown exceeds the file size limit.")
  return text
}

export async function readPrompts({ tree, manifest, portable, warnings }: Components, plugin: string) {
  const plan = new Map<string, PlannedFile>()
  const supports: PlannedFile[] = []
  const visitedSkills = new Set<string>()

  function put(file: PlannedFile) {
    check(safeFile(file.path), "Unsafe plugin component name.")
    const prior = plan.get(file.path)
    if (prior && "source" in prior.input && "source" in file.input && prior.input.source === file.input.source) return
    check(!prior, "Conflicting plugin components.")
    plan.set(file.path, file)
    check(plan.size <= maxFiles, "Too many plugin components.")
  }

  async function support(folder: string, target: string, depth = 0): Promise<void> {
    for (const entry of await tree.list(folder)) {
      if (entry.name === "SKILL.md") continue
      if (supports.length >= supportLimit) {
        warnings.add(omittedDocs)
        return
      }
      if (entry.name === "scripts" || /\.(?:py|sh|mjs|cjs|js|ts|bat|ps1)$/i.test(entry.name)) {
        warnings.add(omittedScripts)
        continue
      }
      if (!safeSegment(entry.name) || /(?:^|[-_.])(?:credentials?|secrets?|tokens?|password|private[-_]key)(?:[._-]|$)/i.test(entry.name)) continue
      const source = append(folder, entry.name)
      const path = append(target, entry.name)
      if (!validReadPath(source)) continue
      if (entry.kind === "directory") {
        if ((depth > 0 || docs.has(entry.name)) && depth < 6) await support(source, path, depth + 1)
        continue
      }
      if (!/\.(?:md|txt)$/i.test(entry.name) || !folder) continue
      check(entry.kind === "file", "Plugin document links are not supported.")
      if (safeFile(path)) supports.push({ path, input: { source } })
      else warnings.add(omittedNames)
    }
  }

  async function skillFolder(folder: string, depth = 0): Promise<void> {
    if (visitedSkills.has(folder)) return
    visitedSkills.add(folder)
    const source = append(folder, "SKILL.md")
    if (await tree.kind(source) === "file") {
      let name = folder ? base(folder) : plugin
      if (depth > 1) {
        // E.g. skills/jira/search and skills/confluence/search must keep distinct namespaces.
        const qualified = folder.split("/").slice(-depth).join("-")
        name = qualified.length <= 64 ? qualified :
          name.slice(0, 50) + "-" + createHash("sha256").update(folder).digest("hex").slice(0, 12)
        warnings.add("Nested skill names include their parent folders to disambiguate them.")
      }
      if (!safeName(name)) {
        warnings.add(omittedNames)
        return
      }
      const target = "skills/" + name
      put({ path: target + "/SKILL.md", input: { source } })
      await support(folder, target)
      return
    }
    if (!folder) return
    for (const entry of await tree.list(folder)) {
      if (!safeName(entry.name) || entry.name === "node_modules" || entry.kind === "file") continue
      check(entry.kind === "directory", "Plugin skill links are not supported.")
      if (depth < 4) await skillFolder(append(folder, entry.name), depth + 1)
      else warnings.add(omittedNames)
    }
  }

  if (await tree.kind("skills") === "directory") await skillFolder("skills")
  if (!portable) {
    for (const value of declarations(manifest.skills)) {
      const folder = value === "." || value === "./" ? "" : componentPath(value)
      if (folder && await tree.kind(folder) !== "directory") {
        warnings.add("A declared skills folder is missing from this package.")
        continue
      }
      await skillFolder(folder)
    }
  }

  async function promptFolder(kind: "commands" | "agents", folder: string, prefix = ""): Promise<void> {
    for (const entry of await tree.list(folder)) {
      const source = append(folder, entry.name)
      const name = append(prefix, entry.name)
      if (!validReadPath(source)) {
        warnings.add(omittedNames)
        continue
      }
      check(entry.kind !== "special", "Plugin component links are not supported.")
      if (entry.kind === "directory" && promptName(name)) await promptFolder(kind, source, name)
      else if (entry.kind === "file" && name.endsWith(".md") && promptName(name.slice(0, -3))) {
        put({ path: kind + "/" + name, input: { source } })
      } else warnings.add(omittedNames)
    }
  }

  for (const kind of ["commands", "agents"] as const) {
    if (manifest[kind] === undefined) {
      if (await tree.kind(kind) === "directory") await promptFolder(kind, kind)
      continue
    }
    for (const value of declarations(manifest[kind])) {
      if (kind === "commands" && record(value)) {
        for (const [name, spec] of Object.entries(value)) {
          check(promptName(name) && record(spec) && (typeof spec.source === "string") !== (typeof spec.content === "string"),
            "Invalid inline command.")
          const path = "commands/" + name + ".md"
          if (typeof spec.content === "string") put({ path, input: { content: spec.content } })
          else {
            const source = componentPath(spec.source)
            check(source.endsWith(".md"), "Expected a Markdown command.")
            put({ path, input: { source } })
          }
        }
        continue
      }
      const source = componentPath(value)
      const type = await tree.kind(source)
      if (type === "directory") await promptFolder(kind, source)
      else if (type === "file" && source.endsWith(".md")) put({ path: kind + "/" + base(source), input: { source } })
      else warnings.add("A declared Markdown component is missing or unsupported.")
    }
  }

  if (plan.size + supports.length > maxFiles) warnings.add(omittedDocs)
  const tasks = [...plan.values(), ...supports.slice(0, maxFiles - plan.size)]
  const files: PluginFile[] = []
  const skills: string[] = []
  const commands: string[] = []
  const agents: string[] = []
  // Preserve deterministic order and cap network concurrency, even when a plugin contains many references.
  for (let start = 0; start < tasks.length; start += 6) {
    const batch = tasks.slice(start, start + 6)
    const pending = await Promise.all(batch.map(async ({ path, input }) =>
      ({ path, raw: "content" in input ? input.content : await tree.read(input.source) })))
    for (const { path, raw } of pending) {
      const content = markdown(path, raw, warnings)
      if (content === undefined) continue
      const [kind, name] = path.split("/")
      if (kind === "commands") commands.push(path.slice(9, -3))
      else if (kind === "agents") agents.push(path.slice(7, -3))
      else if (name && path.endsWith("/SKILL.md")) skills.push(name)
      else if (!name || !skills.includes(name)) continue
      files.push({ path, content })
    }
  }
  return { files, skills, commands, agents }
}
