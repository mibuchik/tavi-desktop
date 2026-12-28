import type { PluginBundle, PluginListing, PluginServer, PluginVendor } from "../../electron/pluginSources/types";
import type { McpServerStatus } from "./types";

export type { PluginBundle, PluginListing, PluginServer, PluginVendor };

/** Compact index for the store and slash menus. Text and process details stay out of the index. */
export interface DesktopPlugin extends PluginListing {
  enabled: boolean;
  digest: string;
  commands: string[];
  agents: string[];
  skills: string[];
  serverCount: number;
}

export interface PluginPreview {
  bundle: PluginBundle;
  /** Single-use capability for the exact bundle held by the main process. */
  receipt?: string;
  installed?: DesktopPlugin;
  servers: McpServerStatus[];
}

export type PluginChange = "enable" | "disable" | "remove";
export type PluginServerChange = "connect" | "disconnect";
export type PluginTarget = "chat" | "code";
export type PluginToolResult = { text: string; isError: boolean };

/** No path, manifest, URL, executable, or server definition can be supplied by the renderer. */
export interface PluginBridge {
  readonly demo?: boolean;
  browse(vendor: PluginVendor, refresh?: boolean): Promise<PluginListing[]>;
  installed(): Promise<DesktopPlugin[]>;
  preview(id: string, from: "catalog" | "installed"): Promise<PluginPreview>;
  pickFolder(): Promise<PluginPreview | null>;
  install(receipt: string): Promise<PluginPreview>;
  change(id: string, digest: string, action: PluginChange): Promise<PluginPreview | null>;
  server(id: string, digest: string, name: string, action: PluginServerChange): Promise<PluginPreview>;
  call(id: string, digest: string, name: string, tool: string, input: string): Promise<PluginToolResult>;
}

type ShortcutGroup = Pick<DesktopPlugin, "id" | "commands" | "agents" | "skills">;
export interface PluginShortcut {
  kind: "command" | "agent" | "skill";
  label: string;
  file: string;
}

export function pluginShortcuts(plugin: ShortcutGroup): PluginShortcut[] {
  const { id, commands, agents, skills } = plugin;
  return [
    ...commands.map((name) => ({ kind: "command" as const, label: `/${id}:${name}`, file: `commands/${name}.md` })),
    ...agents.map((name) => ({ kind: "agent" as const, label: `/${id}:agent:${name}`, file: `agents/${name}.md` })),
    ...skills.map((name) => ({ kind: "skill" as const, label: `/skill ${id}:${name}`, file: `skills/${name}/SKILL.md` })),
  ];
}

/** Only an explicit slash command on the first line can select a plugin. Never scan history for triggers. */
export function parsePluginShortcut(input: string) {
  const match = /^\/(skill\s+)?((?:local-)?(?:openai|claude)-[a-z0-9][a-z0-9_-]{0,63}):([^\s]+)(?:\s+([\s\S]*))?$/i.exec(input.trim());
  if (!match) return null;
  const [, skill, id, name, args] = match;
  return { id, label: `/${skill ? "skill " : ""}${id}:${name}`, args: args?.trim() ?? "" };
}

export function pluginServerName(id: string, name: string): string {
  return `${id}:${name}`;
}

export function describePluginServer(server: PluginServer): string {
  return server.type === "stdio" ? JSON.stringify([server.command, ...server.args]) : server.url;
}

export function hasPluginFeatures(bundle: PluginBundle): boolean {
  return Boolean(bundle.skills.length || bundle.commands.length || bundle.agents.length ||
    bundle.servers.some((server) => server.type !== "sse"));
}
