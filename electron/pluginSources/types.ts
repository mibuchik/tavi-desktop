/** Pure data contract. Validate untrusted IPC in the host. No executable callbacks cross IPC. */
export type PluginVendor = "openai" | "claude"

export interface PluginListing {
  /** Safe stable, lower-case directory slug (vendor + name, bounded). */
  id: string
  vendor: PluginVendor
  name: string
  displayName: string
  description: string
  category: string
  author: string
  version: string
  /** Official catalog commit for remote entries, content hash for local bundles, empty only in a read-only fallback. */
  revision: string
  /** GitHub URL for remote entries, absolute plugin directory for local bundles. */
  source: string
  /** Explanatory message for catalogue records without a supported source. */
  unavailable?: string
}

export type PluginSource =
  | { vendor: PluginVendor; name: string; revision?: string }
  | { directory: string; vendor?: PluginVendor }

export type PluginServer =
  | { name: string; type: "http" | "sse"; url: string }
  | { name: string; type: "stdio"; command: string; args: string[] }

export interface PluginFile {
  /** Validated relative path with forward slashes, normalized to standard component directories. */
  path: string
  content: string
}

export interface PluginBundle extends PluginListing {
  /** SHA-256 of the normalized preview (including source). Compare before installing a fresh read. */
  digest: string
  servers: PluginServer[]
  /** Immediate child directory names of skills/. */
  skills: string[]
  /** Relative names without .md under commands/ and agents/, respectively. */
  commands: string[]
  agents: string[]
  /** UTF-8 component files only. No source manifest, hooks, credentials, executable bits or scripts. */
  files: PluginFile[]
  /** Service names from OpenAI's registered app mappings. Never resolves private connectors. */
  apps: string[]
  /** Missing or skipped functionality, including hooks and credential-dependent transports. */
  warnings: string[]
}

export interface PluginOptions {
  signal?: AbortSignal
  /** Force a fresh snapshot of the official listing. Does not bypass revision pinning. */
  refresh?: boolean
}
