import { randomUUID } from "node:crypto";
import {
  hasPluginFeatures, type PluginBundle, type PluginChange, type PluginListing,
  type PluginPreview, type PluginServerChange, type PluginVendor,
} from "../src/lib/plugins";
import { listPlugins, readPlugin, validatePlugin, type PluginSource } from "./pluginSources";
import type { ApprovePlugin } from "./pluginApprovals";
import { PluginData, pluginSummary, type PluginRecord } from "./pluginData";
import { PluginMcp } from "./pluginMcp";
import { PluginPrompts } from "./pluginPrompts";
import type { NetworkAuditLog } from "./networkAudit";

interface PendingPreview {
  receipt: string;
  bundle: PluginBundle;
  previous?: PluginRecord;
}

export class PluginStore {
  private readonly data: PluginData;
  readonly prompts: PluginPrompts;
  readonly mcp: PluginMcp;
  private listings = new Map<PluginVendor, PluginListing[]>();
  private previewRequest?: AbortController;
  private pending?: PendingPreview;
  private lifetime = new AbortController();

  constructor(
    root: string,
    private readonly approve: ApprovePlugin,
    audit?: NetworkAuditLog,
    private readonly sources = { listPlugins, readPlugin },
  ) {
    this.data = new PluginData(root);
    this.prompts = new PluginPrompts(this.data, approve);
    this.mcp = new PluginMcp(approve, audit);
  }

  async browse(vendor: PluginVendor, refresh = false) {
    if ((vendor !== "openai" && vendor !== "claude") || typeof refresh !== "boolean") {
      throw new Error("Invalid plugin catalog");
    }
    const { signal } = this.lifetime;
    const entries = await this.sources.listPlugins(vendor, "", { refresh, signal });
    signal.throwIfAborted();
    this.listings.set(vendor, entries);
    return entries;
  }

  installed() {
    return this.data.all().map(pluginSummary).sort((a, b) => a.displayName.localeCompare(b.displayName));
  }

  private current(id: string, digest: string): PluginRecord {
    const record = this.data.get(id);
    if (!record || digest !== record.bundle.digest) throw new Error("Plugin unavailable or changed");
    return record;
  }

  private snapshot(record: PluginRecord): PluginPreview {
    return { bundle: record.bundle, installed: pluginSummary(record), servers: this.mcp.statuses(record.bundle.id) };
  }

  async preview(id: string, from: "catalog" | "installed") {
    if (from === "installed") {
      const record = this.data.get(id);
      if (!record) throw new Error("Plugin not installed");
      return this.snapshot(record);
    }
    if (from !== "catalog") throw new Error("Invalid plugin source");
    const listing = [...this.listings.values()].flat().find((entry) => entry.id === id);
    if (!listing || listing.unavailable) throw new Error("Plugin unavailable in this catalog");
    return this.inspect({ name: listing.name, revision: listing.revision, vendor: listing.vendor }, listing);
  }

  /** Main-process only. The folder is from the native picker, never a renderer argument. */
  async pickFolder(pick: () => Promise<string | undefined>) {
    const { signal } = this.lifetime;
    const directory = await pick();
    signal.throwIfAborted();
    return directory ? this.inspect({ directory }) : null;
  }

  private async inspect(source: PluginSource, listing?: PluginListing): Promise<PluginPreview> {
    this.previewRequest?.abort();
    this.pending = undefined;
    this.previewRequest = new AbortController();
    const { signal } = this.previewRequest;
    const raw = await this.sources.readPlugin(source, { signal });
    signal.throwIfAborted();
    const bundle = validatePlugin(raw);
    if (listing && (listing.id !== bundle.id || listing.revision !== bundle.revision)) {
      throw new Error("Plugin catalog changed. Refresh and try again.");
    }
    const previous = this.data.get(bundle.id);
    if (previous?.bundle.digest === bundle.digest) return this.snapshot(previous);
    if (!hasPluginFeatures(bundle)) return { bundle, servers: [] };
    const receipt = randomUUID();
    this.pending = { receipt, bundle, previous };
    return { bundle, receipt, installed: previous && pluginSummary(previous), servers: [] };
  }

  async install(receipt: string) {
    const pending = this.pending;
    if (!pending || pending.receipt !== receipt) throw new Error("Preview expired");
    const { bundle, previous } = pending;
    await this.approve({ action: "install", bundle, previous: previous?.bundle });
    if (this.pending !== pending) throw new Error("Preview expired");
    // No second fetch or filesystem read from the source between review and installation.
    const record = { bundle: validatePlugin(bundle), enabled: false };
    this.data.replace(bundle.id, previous, record);
    this.mcp.close(bundle.id);
    this.pending = undefined;
    return this.snapshot(record);
  }

  async change(id: string, digest: string, action: PluginChange): Promise<PluginPreview | null> {
    const record = this.current(id, digest);
    if (action !== "enable" && action !== "disable" && action !== "remove") throw new Error("Invalid plugin action");
    const { signal } = this.lifetime;
    if (action !== "disable") await this.approve({ action, bundle: record.bundle });
    signal.throwIfAborted();
    if (this.data.get(id) !== record) throw new Error("Plugin changed during approval");
    this.mcp.close(id);
    const next = action === "remove" ? undefined : { bundle: record.bundle, enabled: action === "enable" };
    this.data.replace(id, record, next);
    return next ? this.snapshot(next) : null;
  }

  async server(id: string, digest: string, name: string, action: PluginServerChange) {
    await this.mcp.change(this.current(id, digest), name, action);
    return this.snapshot(this.current(id, digest));
  }

  call(id: string, digest: string, name: string, tool: string, input: string) {
    return this.mcp.call(this.current(id, digest), name, tool, input);
  }

  close() {
    this.lifetime.abort();
    this.lifetime = new AbortController();
    this.previewRequest?.abort();
    this.pending = undefined;
    this.listings.clear();
    this.mcp.close();
  }
}
