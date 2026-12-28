import type { McpToolDef } from "../src/lib/types";
import type { PluginToolResult } from "../src/lib/plugins";

export const MAX_MCP_FRAME = 2 * 1024 * 1024;

export function isMcpObject(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

export function mcpTools(serverName: string, data: unknown): McpToolDef[] {
  if (!isMcpObject(data) || !Array.isArray(data.tools) || data.tools.length > 512) throw new Error("Invalid MCP tools");
  const seen = new Set<string>();
  return data.tools.map((tool: unknown) => {
    if (!isMcpObject(tool) || typeof tool.name !== "string" ||
        !/^[a-zA-Z0-9_.\/-]{1,128}$/.test(tool.name) || seen.has(tool.name)) throw new Error("Invalid MCP tool name");
    seen.add(tool.name);
    const schema = isMcpObject(tool.inputSchema) ? tool.inputSchema : { type: "object", properties: {} };
    if (JSON.stringify(schema).length > 128_000) throw new Error("Oversized MCP tool schema");
    return {
      serverName, name: tool.name,
      fullName: `mcp__${serverName}__${tool.name}`.replace(/[^a-zA-Z0-9_-]/g, "_"),
      description: typeof tool.description === "string" ? tool.description.slice(0, 4096) : "",
      inputSchema: schema,
    };
  });
}

export function mcpToolResult(data: unknown): PluginToolResult {
  if (!isMcpObject(data)) throw new Error("Invalid MCP result");
  const parts = Array.isArray(data.content) ? data.content.map((item: unknown) =>
    isMcpObject(item) && typeof item.text === "string" ? item.text : JSON.stringify(item)) : [];
  if (!parts.length && isMcpObject(data.structuredContent)) parts.push(JSON.stringify(data.structuredContent));
  const text = parts.join("\n") || "(empty tool output)";
  return { text: text.length > 128_000 ? text.slice(0, 128_000) + "\n[…]" : text, isError: data.isError === true };
}
