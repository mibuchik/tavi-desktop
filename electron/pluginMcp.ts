import { pluginServerName, type PluginServer, type PluginServerChange, type PluginToolResult } from "../src/lib/plugins";
import type { McpServerStatus, McpToolDef } from "../src/lib/types";
import { StdioMcpConnection } from "./mcpHost";
import { isMcpObject } from "./mcpProtocol";
import type { NetworkAuditLog } from "./networkAudit";
import type { ApprovePlugin } from "./pluginApprovals";
import type { PluginRecord } from "./pluginData";
import { HttpPluginConnection } from "./pluginHttp";

interface Connection {
  connect(): Promise<void>;
  connected: boolean;
  error?: string;
  tools: McpToolDef[];
  callTool(name: string, args: Record<string, unknown>): Promise<PluginToolResult>;
  close(): void;
}

function openServer(key: string, server: PluginServer, audit?: NetworkAuditLog): Connection {
  if (server.type === "stdio") return new StdioMcpConnection(key, { command: server.command, args: server.args }, true);
  if (server.type === "http") return new HttpPluginConnection(key, server.url, audit);
  throw new Error("Legacy SSE transport unavailable");
}

interface Session {
  plugin: PluginRecord;
  server: PluginServer;
  connecting: boolean;
  connection?: Connection;
}

/** An in-memory overlay. Manual mcp.json, server approvals and plugin launch grants never mix. */
export class PluginMcp {
  private sessions = new Map<string, Session>();

  constructor(
    private readonly approve: ApprovePlugin,
    private readonly audit?: NetworkAuditLog,
    private readonly connect = openServer,
  ) {}

  statuses(id?: string): McpServerStatus[] {
    const statuses: McpServerStatus[] = [];
    for (const [key, { plugin, server, connection }] of this.sessions) {
      if (!connection || (id && plugin.bundle.id !== id)) continue;
      statuses.push({
        name: key, pluginId: plugin.bundle.id, connected: connection.connected, disabled: false,
        tools: connection.tools, error: connection.error?.slice(0, 512),
        command: server.type === "stdio" ? server.command : server.url,
        args: server.type === "stdio" ? server.args : [],
      });
    }
    return statuses;
  }

  private stop(key: string) {
    const session = this.sessions.get(key);
    this.sessions.delete(key);
    session?.connection?.close();
  }

  close(id?: string) {
    for (const [key, session] of this.sessions) {
      if (!id || session.plugin.bundle.id === id) this.stop(key);
    }
  }

  async change(plugin: PluginRecord, name: string, action: PluginServerChange) {
    const { bundle } = plugin;
    const server = bundle.servers.find((item) => item.name === name);
    if (!plugin.enabled || !server || server.type === "sse") throw new Error("MCP server unavailable");
    const key = pluginServerName(bundle.id, name);
    if (action === "disconnect") return this.stop(key);
    if (action !== "connect") throw new Error("Invalid server action");

    const previous = this.sessions.get(key);
    if (previous) {
      if (previous.connecting || previous.connection?.connected) throw new Error("Server already active");
      this.stop(key);
    }
    const session: Session = { plugin, server, connecting: true };
    this.sessions.set(key, session);
    try {
      await this.approve({ action: "connect", bundle, server });
      if (this.sessions.get(key) !== session) throw new Error("Connection cancelled");
      const connection = this.connect(key, server, this.audit);
      session.connection = connection;
      await connection.connect();
      session.connecting = false;
      if (this.sessions.get(key) !== session) throw new Error("Connection cancelled");
      if (!connection.connected) throw new Error(connection.error?.slice(0, 512) || "MCP server disconnected");
    } catch (error) {
      if (this.sessions.get(key) === session) this.stop(key);
      throw error;
    }
  }

  async call(plugin: PluginRecord, name: string, tool: string, input: string) {
    if (!plugin.enabled || typeof name !== "string" || typeof input !== "string" || input.length > 8192) {
      throw new Error("Invalid MCP request");
    }
    const key = pluginServerName(plugin.bundle.id, name);
    const session = this.sessions.get(key);
    const client = session?.connection;
    if (session?.plugin !== plugin || !client?.connected || !client.tools.some((item) => item.name === tool)) {
      throw new Error("MCP tool unavailable");
    }
    let args: unknown;
    try { args = JSON.parse(input); } catch { throw new Error("Expected JSON object"); }
    if (!isMcpObject(args)) throw new Error("Expected JSON object");

    const canonical = JSON.stringify(args);
    if (canonical.length > 8192) throw new Error("Invalid MCP request");
    await this.approve({ action: "call", bundle: plugin.bundle, server: session.server, tool, input: canonical });
    if (this.sessions.get(key) !== session || !client.connected) throw new Error("Connection cancelled");
    const result = await client.callTool(tool, args);
    if (this.sessions.get(key) !== session) throw new Error("Connection cancelled");
    return result;
  }
}
