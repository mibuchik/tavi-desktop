import type { CodeFileNode, CodeGitState } from "./types";

const common = /^(readme(?:\.md)?|package\.json|pyproject\.toml|go\.mod|cargo\.toml|build\.gradle(?:\.kts)?)$/i;
const source = /\.(tsx?|jsx?|py|rs|go|css|s?css|java|kts?|swift|lua|vue|mdx?|toml|json|svelte|c(pp)?|h(pp)?|rb|sh|html?)$/i;

export function projectFiles(tree: CodeFileNode[], git: CodeGitState | null) {
  const modified = new Map(git?.files.map((change) => [change.path.replaceAll("\\", "/"), change]));
  const choices: { path: string; name: string; ext: string; score: number; change?: CodeGitState["files"][number] }[] = [];
  function visit(nodes: CodeFileNode[]) {
    for (const node of nodes) {
      if (node.name.startsWith(".")) continue;
      if (node.isDir) {
        if (node.children) visit(node.children);
        continue;
      }
      if ((!source.test(node.name) && !common.test(node.name)) || /(?:\.lock|[-.]lock\.json)$/i.test(node.name)) continue;
      const change = modified.get(node.relPath.replaceAll("\\", "/"));
      const ext = node.name.includes(".") ? node.name.split(".").at(-1)!.toUpperCase() : "TXT";
      const score = change ? 3 : common.test(node.name) ? 2 : /^(app|main|index)\./i.test(node.name) ? 1 : 0;
      choices.push({ path: node.relPath, name: node.name, ext, change, score });
    }
  }
  visit(tree);
  return choices.sort((a, b) => b.score - a.score).slice(0, 5);
}
