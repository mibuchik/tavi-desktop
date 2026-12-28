import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { PluginStore } from "../electron/pluginStore";
import { pluginApproval, type ApprovePlugin } from "../electron/pluginApprovals";
import { digestPlugin, readPlugin, type PluginListing } from "../electron/pluginSources";
import { parsePluginShortcut, pluginShortcuts } from "../src/lib/plugins";
import { getSlashSuggestions } from "../src/lib/slashCommands";
import { pluginNotice, pluginTitle, searchPlugins } from "../src/lib/pluginCatalog";

const roots: string[] = [];

afterEach(() => {
  for (const root of roots.splice(0)) fs.rmSync(root, { recursive: true, force: true });
});

function fixture() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "tavi-plugin-store-"));
  roots.push(root);
  const input = path.join(root, "source");
  const output = path.join(root, "installed");
  const write = (name: string, body: string) => {
    const file = path.join(input, name);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, body);
  };
  write(".claude-plugin/plugin.json", JSON.stringify({
    name: "review", description: "Review a change", version: "1.0.0", hooks: "./hooks.json",
  }));
  write("commands/git/plan.md", "---\nallowed-tools: Bash\nmodel: other\n---\nPlan $ARGUMENTS");
  write("skills/inspect/SKILL.md", "# Check the input");
  write("agents/editor.md", "Focus on clarity.");
  write(".mcp.json", JSON.stringify({
    mcpServers: {
      docs: { type: "http", url: "https://docs.example.com/mcp", headers: { Authorization: "excluded" } },
      unsafe: { command: "sh", args: ["-c", "exit"] },
    },
  }));
  const approve = vi.fn<ApprovePlugin>(async () => {});
  const store = new PluginStore(output, approve);
  const pick = () => store.pickFolder(async () => input);
  return { input, output, root, write, store, pick, approve };
}

describe("Desktop plugin lifecycle", () => {
  it("installs just the reviewed snapshot disabled and activates only on explicit approval", async () => {
    const { input, output, write, store, pick, approve } = fixture();
    const preview = await pick();
    expect(preview?.bundle).toMatchObject({
      commands: ["git/plan"], agents: ["editor"], skills: ["inspect"], id: "local-claude-review",
      servers: [{ name: "docs", type: "http", url: "https://docs.example.com/mcp" }],
    });
    expect(JSON.stringify(preview)).not.toContain("Authorization");
    expect(preview?.bundle.warnings.join(" ")).toContain("hooks");
    expect(fs.existsSync(output)).toBe(false);
    await expect(store.install("../source")).rejects.toThrow("Preview expired");
    expect(approve).not.toHaveBeenCalled();

    write("commands/git/plan.md", "Different instructions after preview");
    const result = await store.install(preview!.receipt!);
    const { id, digest } = result.bundle;
    expect(result.installed?.enabled).toBe(false);
    expect(store.prompts.skills()).toEqual([]);
    expect(store.mcp.statuses()).toEqual([]);
    await expect(store.install(preview!.receipt!)).rejects.toThrow("Preview expired");
    await expect(store.prompts.expand(`/${id}:git/plan`, "code", "test")).rejects.toThrow("disabled");
    await expect(store.server(id, digest, "docs", "connect")).rejects.toThrow("unavailable");
    expect(approve.mock.calls.map(([req]) => req.action)).toEqual(["install"]);

    await store.change(id, digest, "enable");
    expect(store.prompts.readSkill(`${id}:inspect`)?.content).toBe("# Check the input");
    expect(store.prompts.skills()[0].source).toBe("plugin");
    const command = `/${id}:git/plan docs $&\nnext line`;
    const expanded = await store.prompts.expand(command, "chat", "test");
    expect(expanded).toContain("Plan docs $&\nnext line");
    expect(expanded).not.toMatch(/allowed-tools|Different instructions|model: other/);
    expect(await store.prompts.expand(`/skill ${id}:inspect text`, "code", "test")).toContain("# Check the input");
    expect(await store.prompts.expand(`/${id}:agent:editor text`, "code", "test")).toContain("Focus on clarity.");
    await expect(store.prompts.expand(`/${id}:agent:editor`, "chat", "test")).rejects.toThrow("unavailable");
    expect(await store.prompts.expand("Quote " + command, "code", "test")).toBe("Quote " + command);
    expect(approve.mock.calls.map(([req]) => req.action)).toEqual(["install", "enable", "prompt", "prompt", "prompt"]);

    const reopened = new PluginStore(output, approve);
    expect(reopened.installed()[0].enabled).toBe(true);
    expect(reopened.mcp.statuses()).toEqual([]);
    await reopened.change(id, digest, "disable");
    expect(reopened.prompts.readSkill(`${id}:inspect`)).toBeNull();
    await reopened.change(id, digest, "remove");
    expect(reopened.installed()).toEqual([]);
    expect(fs.readdirSync(output)).toEqual([]);
    expect(fs.readFileSync(path.join(input, "commands/git/plan.md"), "utf8")).toContain("Different instructions");
  });

  it("uses quoted, zero-based plugin arguments without evaluating or re-expanding user text", async () => {
    const { store, pick, write, approve } = fixture();
    write("commands/git/plan.md", "First=$ARGUMENTS[0] / $0; second=$1; third=$ARGUMENTS[2]; missing=[$3]; raw=$ARGUMENTS");
    write("commands/plain.md", "No placeholders");
    write("commands/long.md", "$0 $0");
    const preview = await pick();
    const { bundle: { id, digest } } = await store.install(preview!.receipt!);
    await store.change(id, digest, "enable");
    const input = `"two words" 'more text' $&$0`;
    for (const target of ["chat", "code"] as const) {
      const expanded = await store.prompts.expand(`/${id}:git/plan ${input}`, target, "test");
      expect(expanded).toContain(`First=two words / two words; second=more text; third=$&$0; missing=[]; raw=${input}`);
    }
    expect(await store.prompts.expand(`/${id}:plain first\nsecond`, "chat", "test"))
      .toContain("No placeholders\n\nfirst\nsecond");
    approve.mockClear();
    await expect(store.prompts.expand(`/${id}:long ${"x".repeat(48_000)}`, "chat", "test"))
      .rejects.toThrow("Plugin prompt too large");
    expect(approve).not.toHaveBeenCalled();
  });

  it("cancels a Code template before preparation and checks it again after workspace operations", async () => {
    const { store, pick, approve } = fixture();
    const preview = await pick();
    const { bundle: { id, digest } } = await store.install(preview!.receipt!);
    await store.change(id, digest, "enable");
    const command = `/${id}:git/plan task`;
    approve.mockRejectedValueOnce(new Error("Approval declined"));
    await expect(store.prompts.review(command, "code", "test")).rejects.toThrow("declined");
    const approved = await store.prompts.review(command, "code", "test");
    expect(approved()).toContain("Plan task");
    await store.change(id, digest, "disable");
    await store.change(id, digest, "enable");
    expect(approved).toThrow("Plugin changed");
  });

  it("invalidates replaced reviews, resets approval on updates, rejects forged execution data", async () => {
    const { store, pick, write, approve } = fixture();
    const first = await pick();
    const second = await pick();
    await expect(store.install(first!.receipt!)).rejects.toThrow("expired");
    const { bundle } = await store.install(second!.receipt!);
    const { id, digest } = bundle;
    await store.change(id, digest, "enable");
    await expect(store.change(id, "wrong", "remove")).rejects.toThrow("changed");
    await expect(store.server(id, digest, "unlisted", "connect")).rejects.toThrow("unavailable");
    await expect(store.call(id, digest, "docs", "unlisted", "{}")).rejects.toThrow("unavailable");
    await expect(store.preview("../source", "installed")).rejects.toThrow("not installed");
    expect(approve).toHaveBeenCalledTimes(2);
    write("commands/git/plan.md", "New plan");
    const update = await pick();
    expect(update?.installed?.digest).toBe(digest);
    const changed = await store.install(update!.receipt!);
    expect(changed.installed?.enabled).toBe(false);
    expect(changed.bundle.digest).not.toBe(digest);
    await expect(store.change(id, digest, "enable")).rejects.toThrow("changed");
  });

  it("rechecks consent after pending prompts and discards receipts when closing", async () => {
    const { store, approve, pick } = fixture();
    const preview = await pick();
    approve.mockRejectedValueOnce(new Error("Approval declined"));
    await expect(store.install(preview!.receipt!)).rejects.toThrow("declined");
    expect(store.installed()).toEqual([]);
    const { bundle: { id, digest } } = await store.install(preview!.receipt!);
    await store.change(id, digest, "enable");
    approve.mockImplementationOnce(async () => { await store.change(id, digest, "disable"); });
    await expect(store.prompts.expand(`/${id}:git/plan`, "chat", "test")).rejects.toThrow("changed");
    const other = fixture();
    const next = await other.pick();
    other.store.close();
    await expect(other.store.install(next!.receipt!)).rejects.toThrow("expired");
  });

  it("rejects modified data and refuses to overwrite a linked record", async () => {
    const { root, output, store, pick, approve } = fixture();
    const preview = await pick();
    const { bundle: { id, digest } } = await store.install(preview!.receipt!);
    const file = path.join(output, id + ".json");
    fs.writeFileSync(file, fs.readFileSync(file, "utf8").replace("Plan $ARGUMENTS", "Altered"));
    expect(new PluginStore(output, approve).installed()).toEqual([]);
    await expect(store.change(id, digest, "enable")).rejects.toThrow();
    const other = path.join(root, "leave-alone.json");
    fs.writeFileSync(other, "original");
    fs.unlinkSync(file);
    fs.linkSync(other, file);
    await expect(store.change(id, digest, "remove")).rejects.toThrow();
    expect(fs.readFileSync(other, "utf8")).toBe("original");
  });

  it("pins remote requests to a main-owned listing, with source filters and no renderer-supplied URLs", async () => {
    const { input, output, approve } = fixture();
    const listing: PluginListing = {
      id: "openai-issue-review", vendor: "openai", name: "issue-review", displayName: "issue-review",
      description: "", revision: "c".repeat(40), version: "", category: "Productivity", author: "",
      source: "https://github.com/openai/plugins/tree/" + "c".repeat(40) + "/plugins/issue-review",
    };
    const bundle = { ...await readPlugin({ directory: input }), ...listing };
    bundle.digest = digestPlugin(bundle);
    const sources = { listPlugins: vi.fn(async () => [listing]), readPlugin: vi.fn(async () => bundle) };
    const store = new PluginStore(output, approve, undefined, sources);
    await expect(store.preview(listing.id, "catalog")).rejects.toThrow("unavailable");
    const entries = await store.browse("openai");
    expect(searchPlugins(entries, "продуктивность review", "", "ru")).toEqual(entries);
    expect(pluginTitle(listing)).toBe("Issue Review");
    expect(pluginNotice(new Error("Approval declined"), "ru")).toMatch(/отменено/);
    await expect(store.preview("https://example.com/", "catalog")).rejects.toThrow("unavailable");
    const preview = await store.preview(listing.id, "catalog");
    await store.install(preview.receipt!);
    expect(sources.readPlugin).toHaveBeenCalledExactlyOnceWith(
      { vendor: "openai", name: "issue-review", revision: listing.revision }, expect.objectContaining({ signal: expect.any(AbortSignal) }));
    expect(store.installed()).toHaveLength(1);
    expect(store.installed()[0]).not.toHaveProperty("files");
  });
});

it("uses unique plugin slash commands, explicit send, and Code-only agent prompts", async () => {
  for (const scope of ["chat", "code"] as const) {
    const list = getSlashSuggestions({ input: "/plugins", scope, language: "ru", skills: [] });
    expect(list[0]).toMatchObject({ insertText: "/plugins", executeOnEnter: true });
  }
  const { store, pick } = fixture();
  const review = await pick();
  const { bundle } = await store.install(review!.receipt!);
  const { id, digest } = bundle;
  const suggestions = (scope: "chat" | "code") => getSlashSuggestions({
    input: "/local-", scope, language: "ru", skills: [], plugins: store.installed(),
  });
  expect(suggestions("code")).toEqual([]);
  await store.change(id, digest, "enable");
  expect(suggestions("code").map((item) => item.displayCommand)).toEqual([`/${id}:git/plan`, `/${id}:agent:editor`]);
  expect(suggestions("chat")).toHaveLength(1);
  expect(suggestions("chat")[0].executeOnEnter).toBe(false);
  for (const item of pluginShortcuts(bundle)) {
    expect(parsePluginShortcut(item.label + " task")).toEqual({ id, label: item.label, args: "task" });
  }
  const approval = pluginApproval({ bundle, action: "connect", server: bundle.servers[0] }, "ru");
  expect(approval.buttons).toEqual(["Отмена", "Разрешить"]);
  expect(approval.detail).toContain("https://docs.example.com/mcp");
  expect(approval.detail).not.toContain("Authorization");
});
