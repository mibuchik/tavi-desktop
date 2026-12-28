import { IncomingMessage } from "node:http";
import { Socket } from "node:net";
import { describe, expect, it, vi } from "vitest";
import { HttpPluginConnection, isPublicMcpAddress, readMcpResponse } from "../electron/pluginHttp";
import { PluginMcp } from "../electron/pluginMcp";
import { StdioMcpConnection } from "../electron/mcpHost";
import { mcpTools } from "../electron/mcpProtocol";
import { pluginApproval, visibleValue, type ApprovePlugin } from "../electron/pluginApprovals";
import type { PluginRecord } from "../electron/pluginData";

const tool = { name: "lookup", description: "Look up one entry", inputSchema: { type: "object", properties: {} } };
const tools = mcpTools("openai-example:docs", { tools: [tool] });
const fixture: PluginRecord = {
  enabled: true,
  bundle: {
    name: "example", id: "openai-example", vendor: "openai", displayName: "Example", description: "",
    category: "", author: "", version: "", source: "test", revision: "revision", digest: "digest",
    commands: [], agents: [], skills: [], warnings: [], files: [], apps: [],
    servers: [
      { name: "docs", type: "http", url: "https://docs.example.com/mcp" },
      { name: "local", type: "stdio", command: "test-mcp", args: ["--demo"] },
      { name: "legacy", type: "sse", url: "https://docs.example.com/sse" },
    ],
  },
};

function mockOverlay() {
  const conn = {
    connected: true, connect: vi.fn(async () => {}), tools,
    close: vi.fn(), callTool: vi.fn(async () => ({ text: "fixture", isError: false })),
  };
  const create = vi.fn(() => conn);
  const approve = vi.fn<ApprovePlugin>(async () => {});
  const host = new PluginMcp(approve, undefined, create);
  return { conn, host, create, approve };
}

describe("Desktop plugin MCP consent", () => {
  it("requires native consent for the reviewed server before connecting, then for each announced tool and payload", async () => {
    const { conn, host, create, approve } = mockOverlay();
    await expect(host.change(fixture, "legacy", "connect")).rejects.toThrow("unavailable");
    await expect(host.change(fixture, "missing", "connect")).rejects.toThrow("unavailable");
    await expect(host.change({ ...fixture, enabled: false }, "docs", "connect")).rejects.toThrow("unavailable");
    expect(approve).not.toHaveBeenCalled();
    approve.mockRejectedValueOnce(new Error("declined"));
    await expect(host.change(fixture, "local", "connect")).rejects.toThrow("declined");
    expect(create).not.toHaveBeenCalled();
    const dialog = pluginApproval(approve.mock.calls[0][0], "en");
    expect(dialog.detail).toContain('["test-mcp","--demo"]');
    expect(dialog.detail).toContain("user permissions");
    expect(visibleValue("first\nsecond\u202e")).toBe("first\\u000asecond\\u202e");

    await host.change(fixture, "docs", "connect");
    expect(host.statuses()[0]).toMatchObject({ pluginId: fixture.bundle.id, name: "openai-example:docs", connected: true });
    expect(create).toHaveBeenCalledOnce();
    await expect(host.call(fixture, "docs", "invented", "{}")).rejects.toThrow("unavailable");
    await expect(host.call(fixture, "docs", "lookup", "[]")).rejects.toThrow("JSON object");
    await expect(host.call(fixture, "docs", "lookup", "x".repeat(8193))).rejects.toThrow("Invalid");
    expect(conn.callTool).not.toHaveBeenCalled();
    approve.mockRejectedValueOnce(new Error("declined"));
    await expect(host.call(fixture, "docs", "lookup", "{}")).rejects.toThrow("declined");
    expect(conn.callTool).not.toHaveBeenCalled();
    const result = await host.call(fixture, "docs", "lookup", '{ "term": "hello" }');
    expect(result.text).toBe("fixture");
    expect(approve.mock.calls.at(-1)?.[0]).toMatchObject({ action: "call", tool: "lookup", input: '{"term":"hello"}' });
    expect(conn.callTool).toHaveBeenCalledExactlyOnceWith("lookup", { term: "hello" });
    host.close(fixture.bundle.id);
    expect(conn.close).toHaveBeenCalledOnce();
    expect(host.statuses()).toEqual([]);
    await expect(host.call(fixture, "docs", "lookup", "{}")).rejects.toThrow("unavailable");
  });

  it("revokes pending approvals when a plugin is disabled or the window closes", async () => {
    const { host, approve, create, conn } = mockOverlay();
    approve.mockImplementationOnce(async () => host.close());
    await expect(host.change(fixture, "docs", "connect")).rejects.toThrow("cancelled");
    expect(create).not.toHaveBeenCalled();
    await host.change(fixture, "docs", "connect");
    approve.mockImplementationOnce(async () => host.close(fixture.bundle.id));
    await expect(host.call(fixture, "docs", "lookup", "{}")).rejects.toThrow("cancelled");
    expect(conn.callTool).not.toHaveBeenCalled();
    expect(host.statuses()).toEqual([]);
  });
});

describe("Desktop plugin network transport", () => {
  it("rejects local, private, reserved and mapped addresses", () => {
    for (const ip of [
      "not-an-ip", "127.0.0.1", "0.0.0.0", "10.1.2.3", "100.127.0.1", "169.254.169.254", "172.31.22.1",
      "192.168.3.4", "198.18.1.1", "224.1.2.3", "255.255.255.255", "::1", "::ffff:10.0.0.1", "fe80::1",
      "64:ff9b::1", "2002:7f00:1::", "2001:db8::1", "fd00::5", "2001::1",
    ]) expect(isPublicMcpAddress(ip), ip).toBe(false);
    expect(isPublicMcpAddress("1.1.1.1")).toBe(true);
    expect(isPublicMcpAddress("2606:4700:4700::1111")).toBe(true);
    for (const endpoint of ["http://example.com", "https://user:pass@example.com", "https://127.0.0.1", "https://[::1]", "https://example.com:8443"]) {
      expect(() => new HttpPluginConnection("example", endpoint)).toThrow();
    }
  });

  it("negotiates sessions over Streamable HTTP without exposing session identifiers", async () => {
    const post = vi.fn(async ({ method }: { method: string }) => {
      if (method === "initialize") return { result: { protocolVersion: "2025-06-18" }, session: "private-id" };
      if (method === "tools/list") return { result: { tools: [tool] } };
      if (method === "tools/call") return { result: { content: [{ type: "text", text: "answer" }] } };
      return { result: undefined };
    });
    const conn = new HttpPluginConnection("plugin:docs", "https://example.com/mcp", undefined, post);
    await conn.connect();
    expect(conn.connected).toBe(true);
    expect(JSON.stringify(conn.tools)).not.toContain("private-id");
    expect(await conn.callTool("lookup", { term: "input" })).toEqual({ text: "answer", isError: false });
    expect(post.mock.calls.map(([item]) => item.method)).toEqual([
      "initialize", "notifications/initialized", "tools/list", "tools/call",
    ]);
    expect(post.mock.calls[3][0]).toMatchObject({
      version: "2025-06-18", session: "private-id", params: { name: "lookup", arguments: { term: "input" } },
    });
    conn.close();
    expect(conn.tools).toEqual([]);
    await expect(conn.callTool("lookup", {})).rejects.toThrow("disconnected");
  });

  it("supports JSON and framed SSE responses and rejects unrelated replies and malformed definitions", async () => {
    const response = (type: string, ...chunks: string[]) => {
      const message = new IncomingMessage(new Socket());
      message.headers["content-type"] = type;
      for (const chunk of chunks) message.push(Buffer.from(chunk));
      message.push(null);
      return message;
    };
    const json = JSON.stringify({ jsonrpc: "2.0", id: 2, result: { done: true } });
    await expect(readMcpResponse(response("application/json", json), 2)).resolves.toEqual({ done: true });
    const stream = response("text/event-stream; charset=utf-8", "data: {\"method\":\"ignored\"}\n\n", "data: ", json, "\r\n\r\n");
    await expect(readMcpResponse(stream, 2)).resolves.toEqual({ done: true });
    await expect(readMcpResponse(response("application/json", json), 3)).rejects.toThrow("Invalid");
    await expect(readMcpResponse(response("text/html", "<script>"), 2)).rejects.toThrow("content type");
    expect(() => mcpTools("example", { tools: [tool, tool] })).toThrow("name");
    expect(() => mcpTools("example", { tools: [{ name: "a\nb" }] })).toThrow("name");
  });
});

it("uses an isolated working directory and an allowlisted environment for a synthetic stdio fixture", async () => {
  // This process is entirely authored here. No installed plugin, external package or network is used.
  const script = [
    'const rl = require("node:readline").createInterface({ input: process.stdin });',
    'rl.on("line", line => { const {id,method} = JSON.parse(line); if (!id) return;',
    'const result = method === "initialize" ? {protocolVersion:"2024-11-05"} : method === "tools/list" ?',
    '{tools:[{name:"inspect"}]} : {content:[{text:JSON.stringify({cwd:process.cwd(),env:process.env.TAVI_TEST_MARKER})}]};',
    'process.stdout.write(JSON.stringify({jsonrpc:"2.0",id,result})+"\\n"); });',
  ].join(" ");
  vi.stubEnv("TAVI_TEST_MARKER", "not-forwarded");
  const conn = new StdioMcpConnection("example", { command: process.execPath, args: ["-e", script] }, true);
  try {
    await conn.connect();
    expect(conn.connected, conn.error).toBe(true);
    expect(conn.tools[0].name).toBe("inspect");
    const result = await conn.callTool("inspect", {});
    expect(result.text).toContain("tavi-plugin-");
    expect(result.text).not.toContain("not-forwarded");
  } finally {
    conn.close();
    vi.unstubAllEnvs();
  }
  expect(conn.connected).toBe(false);
});
