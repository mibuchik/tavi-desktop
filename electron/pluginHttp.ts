import { lookup } from "node:dns/promises";
import https from "node:https";
import { BlockList, isIP } from "node:net";
import type { IncomingMessage } from "node:http";
import type { McpToolDef } from "../src/lib/types";
import { isMcpObject, MAX_MCP_FRAME, mcpToolResult, mcpTools } from "./mcpProtocol";
import type { NetworkAuditLog } from "./networkAudit";

// Exclude special-use prefixes as well as ordinary private and link-local ranges.
// Remote plugin servers cannot opt into intranet access or change destinations via redirects.
const excluded = new BlockList();
for (const cidr of [
  "0.0.0.0/8", "10.0.0.0/8", "100.64.0.0/10", "127.0.0.0/8", "169.254.0.0/16", "172.16.0.0/12",
  "192.0.0.0/24", "192.0.2.0/24", "192.31.196.0/24", "192.52.193.0/24", "192.88.99.0/24",
  "192.168.0.0/16", "192.175.48.0/24", "198.18.0.0/15", "198.51.100.0/24", "203.0.113.0/24",
  "224.0.0.0/4", "240.0.0.0/4", "168.63.129.16/32",
  "2001::/23", "2001:db8::/32", "2002::/16", "3fff::/20", "2620:4f:8000::/48",
]) {
  const [address, bits] = cidr.split("/");
  excluded.addSubnet(address, Number(bits), address.includes(":") ? "ipv6" : "ipv4");
}

export function isPublicMcpAddress(ip: string): boolean {
  if (isIP(ip) === 4) return !excluded.check(ip);
  return isIP(ip) === 6 && /^[23][\da-f]{3}:/i.test(ip) && !ip.includes("%") && !excluded.check(ip, "ipv6");
}

function rpcResult(value: unknown, id: number): unknown {
  if (!isMcpObject(value) || value.jsonrpc !== "2.0" || value.id !== id || "method" in value) {
    throw new Error("Invalid MCP response");
  }
  if ("error" in value) throw new Error("MCP request rejected by server");
  if (!("result" in value)) throw new Error("Missing MCP result");
  return value.result;
}

/** Streamable HTTP can return JSON or a short event stream per request. Ignore notifications
 * and never accept server-initiated sampling, filesystem access or credential prompts. */
export async function readMcpResponse(res: IncomingMessage, id: number): Promise<unknown> {
  const type = res.headers["content-type"]?.split(";")[0].trim().toLowerCase();
  if (type !== "application/json" && type !== "text/event-stream") throw new Error("Invalid MCP content type");
  res.setEncoding("utf8");
  let text = "";
  let total = 0;
  for await (const chunk of res) {
    total += Buffer.byteLength(chunk);
    if (total > MAX_MCP_FRAME) throw new Error("MCP response too large");
    text += chunk;
    if (type === "application/json") continue;
    let end: RegExpExecArray | null;
    while ((end = /\r?\n\r?\n/.exec(text))) {
      const data = text.slice(0, end.index).split(/\r?\n/).filter((line) => line.startsWith("data:"))
        .map((line) => line.slice(5).trimStart()).join("\n");
      text = text.slice(end.index + end[0].length);
      if (!data) continue;
      const value: unknown = JSON.parse(data);
      if (isMcpObject(value) && value.id === id && !("method" in value)) return rpcResult(value, id);
    }
  }
  if (type === "application/json") return rpcResult(JSON.parse(text), id);
  throw new Error("Incomplete MCP event stream");
}

interface Post {
  url: URL;
  signal: AbortSignal;
  id?: number;
  method: string;
  params: Record<string, unknown>;
  version?: string;
  session?: string;
  audit?: NetworkAuditLog;
}

async function postMcp({ url, signal, id, method, params, version, session, audit }: Post) {
  const body = JSON.stringify({ jsonrpc: "2.0", id, method, params });
  // Resolve once per request. Send to the checked IP, retaining the original Host and TLS name.
  // No proxy, browser cookies, inherited HTTP agent, authorization, or redirect following.
  const addresses = await lookup(url.hostname, { all: true });
  signal.throwIfAborted();
  if (!addresses.length || addresses.some((entry) => !isPublicMcpAddress(entry.address))) {
    throw new Error("MCP server must resolve to a public address");
  }
  const chosen = addresses.find((entry) => entry.family === 4) ?? addresses[0];
  const response = await new Promise<IncomingMessage>((resolve, reject) => {
    const request = https.request({
      protocol: "https:", hostname: chosen.address, port: 443, servername: url.hostname,
      path: url.pathname + url.search, rejectUnauthorized: true, agent: false, signal, method: "POST",
      headers: {
        Host: url.hostname, Accept: "application/json, text/event-stream", "Content-Type": "application/json",
        "Content-Length": Buffer.byteLength(body),
        ...(version ? { "MCP-Protocol-Version": version } : {}),
        ...(session ? { "Mcp-Session-Id": session } : {}),
      },
    }, resolve);
    request.on("error", reject);
    request.end(body);
  });
  try {
    const status = response.statusCode;
    audit?.record({ url: url.href, method: "POST", bytesOut: Buffer.byteLength(body), status, scope: "cloud" });
    if (status === 401 || status === 403) throw new Error("MCP authorization required");
    if (id === undefined && status === 202) return { result: undefined };
    if (status !== 200 || id === undefined) throw new Error(`MCP HTTP ${status}`);
    const sid = response.headers["mcp-session-id"];
    if (sid !== undefined && (typeof sid !== "string" || !/^[\x21-\x7e]{1,512}$/.test(sid))) {
      throw new Error("Invalid MCP session");
    }
    return { result: await readMcpResponse(response, id), session: sid };
  } finally {
    response.destroy();
  }
}

export class HttpPluginConnection {
  private readonly url: URL;
  private abort = new AbortController();
  private next = 1;
  private version?: string;
  private session?: string;
  connected = false;
  tools: McpToolDef[] = [];

  constructor(
    private readonly name: string,
    endpoint: string,
    private readonly audit?: NetworkAuditLog,
    private readonly post = postMcp,
  ) {
    const url = new URL(endpoint);
    if (url.protocol !== "https:" || url.port || url.username || url.password || url.hash ||
        !url.hostname.includes(".") || isIP(url.hostname) || url.hostname.includes(":")) {
      throw new Error("Invalid MCP endpoint");
    }
    this.url = url;
  }

  private async request(method: string, params: Record<string, unknown>) {
    const signal = AbortSignal.any([this.abort.signal, AbortSignal.timeout(method === "tools/call" ? 30_000 : 12_000)]);
    signal.throwIfAborted();
    const result = await this.post({
      url: this.url, signal, method, params, session: this.session, version: this.version, audit: this.audit,
      id: method.startsWith("notifications/") ? undefined : this.next++,
    });
    signal.throwIfAborted();
    if (method === "initialize") this.session = result.session;
    return result.result;
  }

  async connect() {
    const hello = await this.request("initialize", {
      protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "tavi-desktop", version: "1" },
    });
    if (!isMcpObject(hello) || (hello.protocolVersion !== "2025-06-18" && hello.protocolVersion !== "2025-03-26")) {
      throw new Error("Unsupported MCP protocol version");
    }
    this.version = hello.protocolVersion;
    await this.request("notifications/initialized", {});
    this.tools = mcpTools(this.name, await this.request("tools/list", {}));
    this.connected = true;
  }

  async callTool(name: string, args: Record<string, unknown>) {
    if (!this.connected) throw new Error("MCP server disconnected");
    return mcpToolResult(await this.request("tools/call", { name, arguments: args }));
  }

  close() {
    this.abort.abort();
    this.session = undefined;
    this.tools = [];
    this.connected = false;
  }
}
