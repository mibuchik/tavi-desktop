import { defaultCodeModelSpec, validatedChatModel, validatedCodeModel } from "../src/lib/modelSelection";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { canonicalWorkspace } from "./workspacePolicy";
import { normalizeEndpoint } from "./endpoints";
import { removeArtifactFromMessageContent } from "../src/lib/artifacts";
import { estimateChatMessagesTokens } from "../src/lib/contextBudget";
import { defaultDataDir, defaultGatewayKey, defaultModelsDir } from "./profilePaths";
export { defaultConfigDir, defaultDataDir } from "./profilePaths";
import { DEFAULT_SKILLS_REPO, currentSkillsRepo } from "./skillStore";
import type {
  AppSettings,
  AutomationRule,
  AutomationRuleInput,
  AutomationRunLog,
  ChatMessage,
  ChatThread,
  CodeRunRecord,
  CodeSession,
  EffortLevel,
  ExternalApiProvider,
  MessageMetrics,
  PermissionMode,
  Project,
  ProjectFile,
  SideQuestionRecord,
  WorkspaceArtifactEntry,
} from "../src/lib/types";

interface StoredNote {
  id: string;
  workspaceDir: string;
  title: string;
  content: string;
  updatedAt: number;
}

interface PersistedData {
  version: 1;
  settings: AppSettings;
  projects: Project[];
  threads: ChatThread[];
  codeSessions?: CodeSession[];
  sideQuestions?: SideQuestionRecord[];
  workspaceNotes?: StoredNote[];
  automations?: AutomationRule[];
  approvedWorkspaces?: Record<string, string>;
  gatewayApproval?: { origin: string; keyPath: string };
}

// Migrate model metadata only. User text, attachments, completed runs and third-party IDs stay intact.
function migrateStoredModels(data: PersistedData): boolean {
  let changed = false;
  function chat(model: string): string {
    const next = validatedChatModel(model);
    if (next !== model) changed = true;
    return next;
  }
  function code(spec: string): string {
    const next = validatedCodeModel(spec);
    if (next !== spec) changed = true;
    return next;
  }

  data.settings.defaultModel = chat(data.settings.defaultModel);
  for (const thread of data.threads) {
    if (!thread || typeof thread !== "object") continue;
    thread.model = chat(thread.model);
    if (!Array.isArray(thread.messages)) continue;
    for (const message of thread.messages) {
      if (message?.model !== undefined) message.model = chat(message.model);
    }
  }
  for (const session of data.codeSessions ?? []) {
    session.modelSpec = code(session.modelSpec);
    for (const run of session.runs) run.modelSpec = code(run.modelSpec);
  }
  for (const question of data.sideQuestions ?? []) question.model = chat(question.model);
  for (const rule of data.automations ?? []) rule.modelSpec = code(rule.modelSpec);
  return changed;
}

export function defaultSettings(): AppSettings {
  return {
    apiUrl: "http://127.0.0.1:8787",
    keyPath: defaultGatewayKey(),
    modelsDir: defaultModelsDir(),
    defaultModel: "xallmi-lem",
    defaultEffort: "high",
    megaThink: false,
    workspaceDir: "",
    recentWorkspaces: [],
    theme: "warm-charcoal",
    reduceMotion: false,
    language: "ru",
    skillsRegistryRepo: DEFAULT_SKILLS_REPO,
    skillsRegistryBranch: "main",
    externalProviders: [],
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}

function requireRecords(value: unknown): asserts value is Record<string, unknown>[] {
  if (!Array.isArray(value) || !value.every(isRecord)) throw new Error("Invalid profile collection.");
}

function parseProfile(bytes: Buffer): PersistedData {
  const json: unknown = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
  if (!isRecord(json) || json.version !== 1 || !isRecord(json.settings)) throw new Error("Unsupported profile.");
  if (json.threads === undefined && json.projects === undefined && json.codeSessions === undefined) {
    throw new Error("Missing profile history.");
  }
  // Older profiles may omit optional sections. Never normalize malformed
  // collections to empty arrays, which would silently discard their contents.
  for (const key of ["threads", "projects", "codeSessions", "workspaceNotes", "sideQuestions", "automations"]) {
    if (json[key] !== undefined) requireRecords(json[key]);
  }
  const parsed = json as Partial<PersistedData>;
  for (const thread of parsed.threads ?? []) {
    requireRecords(thread.messages);
    if (typeof thread.id !== "string" || thread.messages.some(m => typeof m.content !== "string")) {
      throw new Error("Invalid chat history.");
    }
  }
  for (const session of [...(parsed.codeSessions ?? []), ...(parsed.automations ?? [])]) {
    if (session.runs !== undefined) requireRecords(session.runs);
  }
  for (const project of parsed.projects ?? []) {
    if (project.files !== undefined) requireRecords(project.files);
  }
  if (json.settings.externalProviders !== undefined) requireRecords(json.settings.externalProviders);
  if (json.settings.recentWorkspaces !== undefined && !Array.isArray(json.settings.recentWorkspaces)) {
    throw new Error("Invalid workspace list.");
  }
  if (json.approvedWorkspaces !== undefined && !isRecord(json.approvedWorkspaces)) {
    throw new Error("Invalid workspace approvals.");
  }
  const mergedSettings: AppSettings = { ...defaultSettings(), ...(parsed.settings || {}) };
  if (mergedSettings.skillsRegistryRepo) {
    mergedSettings.skillsRegistryRepo = currentSkillsRepo(mergedSettings.skillsRegistryRepo);
  }
  // Migrate legacy default where workspaceDir was auto-filled with os.homedir() before user picked a folder
  if (
    mergedSettings.workspaceDir &&
    path.resolve(mergedSettings.workspaceDir) === path.resolve(os.homedir()) &&
    (!Array.isArray(mergedSettings.recentWorkspaces) || mergedSettings.recentWorkspaces.length === 0)
  ) {
    mergedSettings.workspaceDir = "";
  }
  const rawCodeSessions = Array.isArray(parsed.codeSessions) ? parsed.codeSessions : [];
  const approvedWorkspaces: Record<string, string> = Object.create(null);
  const recent = Array.isArray(mergedSettings.recentWorkspaces) ? mergedSettings.recentWorkspaces : [];
  if (parsed.approvedWorkspaces && typeof parsed.approvedWorkspaces === "object") {
    for (const [alias, canonical] of Object.entries(parsed.approvedWorkspaces)) {
      if (typeof canonical === "string" && path.isAbsolute(alias) && path.isAbsolute(canonical)) approvedWorkspaces[alias] = canonical;
    }
  } else {
    // Migrate only roots already recorded as selected, not paths saved in arbitrary sessions.
    for (const dir of [mergedSettings.workspaceDir, ...recent]) {
      try {
        const canonical = canonicalWorkspace(dir);
        approvedWorkspaces[dir] = canonical;
        approvedWorkspaces[canonical] = canonical;
      } catch { /* Ignore unavailable legacy directories. */ }
    }
  }
  mergedSettings.workspaceDir = approvedWorkspaces[mergedSettings.workspaceDir] || "";
  mergedSettings.recentWorkspaces = [...new Set(recent.map((dir) => approvedWorkspaces[dir]).filter(Boolean))];
  const canonicalSavedRoot = (dir: string) => approvedWorkspaces[dir] || dir;
  const sanitizedCodeSessions: CodeSession[] = rawCodeSessions.map(({ xallSessionId, ...sess }: CodeSession & { xallSessionId?: string }) => ({
    ...sess,
    cliSessionId: sess.cliSessionId ?? xallSessionId,
    workspaceDir: canonicalSavedRoot(sess.workspaceDir),
    runs: Array.isArray(sess.runs)
      ? sess.runs.map((r) =>
          r.status === "running"
            ? { ...r, status: "error" as const, finishedAt: r.finishedAt || Date.now() }
            : r,
        )
      : [],
  }));
  const rawAutomations = Array.isArray(parsed.automations) ? parsed.automations : [];
  const sanitizedAutomations: AutomationRule[] = rawAutomations.map((rule) => ({
    ...rule,
    workspaceDir: canonicalSavedRoot(rule.workspaceDir),
    lastStatus: rule.lastStatus === "running" ? "error" : rule.lastStatus,
    runs: Array.isArray(rule.runs) ? rule.runs.slice(0, 10) : [],
  }));
  return {
    version: 1,
    settings: mergedSettings,
    projects: Array.isArray(parsed.projects) ? parsed.projects : [],
    threads: Array.isArray(parsed.threads) ? parsed.threads : [],
    codeSessions: sanitizedCodeSessions,
    sideQuestions: Array.isArray(parsed.sideQuestions)
      ? parsed.sideQuestions.map((entry) => ({ ...entry, workspaceDir: canonicalSavedRoot(entry.workspaceDir) }))
      : [],
    workspaceNotes: Array.isArray(parsed.workspaceNotes)
      ? parsed.workspaceNotes.map((entry) => ({ ...entry, workspaceDir: canonicalSavedRoot(entry.workspaceDir) }))
      : [],
    automations: sanitizedAutomations,
    approvedWorkspaces,
    gatewayApproval: parsed.gatewayApproval,
  };
}

function readProfileFile(file: string): Buffer | undefined {
  const info = fs.lstatSync(file, { throwIfNoEntry: false });
  if (!info) return undefined;
  if (!info.isFile()) throw new Error("Expected a regular profile file.");
  return fs.readFileSync(file);
}

function writeProfileFile(file: string, bytes: Buffer): void {
  const tmp = `${file}.tmp-${crypto.randomUUID()}`;
  const fd = fs.openSync(tmp, "wx", 0o600);
  try {
    try {
      fs.writeFileSync(fd, bytes);
      fs.fsyncSync(fd);
    } finally {
      fs.closeSync(fd);
    }
    fs.renameSync(tmp, file);
  } catch (err) {
    fs.rmSync(tmp, { force: true });
    throw err;
  }
}

function digest(bytes: Buffer | undefined): string | undefined {
  return bytes && crypto.createHash("sha256").update(bytes).digest("hex");
}

export class ProfileRecoveryError extends Error {
  constructor(readonly filePath: string, readonly backupAvailable: boolean, cause: unknown) {
    super(`Unable to load the Tavi profile at ${filePath}. Saving is disabled.`, { cause });
  }
}

export class DesktopStore {
  readonly filePath: string;
  private data: PersistedData;
  private persistedDigest?: string;

  constructor(filePath?: string) {
    this.filePath = filePath || path.join(defaultDataDir(), "state.json");
    try {
      const primary = readProfileFile(this.filePath);
      if (primary === undefined) {
        if (fs.lstatSync(this.filePath + ".bak", { throwIfNoEntry: false })) throw new Error("Missing primary profile.");
        this.data = { version: 1, settings: defaultSettings(), projects: [], threads: [], codeSessions: [] };
        return;
      }
      this.data = parseProfile(primary);
      this.persistedDigest = digest(primary);
    } catch (error) {
      let backupAvailable = false;
      try {
        const backup = readProfileFile(this.filePath + ".bak");
        if (backup) {
          parseProfile(backup);
          backupAvailable = true;
        }
      } catch { /* Never offer a damaged or inaccessible backup. */ }
      throw new ProfileRecoveryError(this.filePath, backupAvailable, error);
    }
    const migrated = migrateStoredModels(this.data);
    // Save migrated root identities before legacy paths can be re-resolved.
    if (migrated || (this.data.settings.workspaceDir && this.data.approvedWorkspaces)) this.persist();
  }

  /** Called only after a native recovery prompt, before opening any UI or running automations. */
  static restoreBackup(filePath: string): string | undefined {
    const backup = readProfileFile(filePath + ".bak");
    if (!backup) throw new Error("No backup available.");
    parseProfile(backup);
    const primary = readProfileFile(filePath);
    let archive: string | undefined;
    if (primary) {
      let valid = true;
      try { parseProfile(primary); } catch { valid = false; }
      if (valid) throw new Error("The profile is readable again. Reopen Tavi Desktop.");
      archive = `${filePath}.damaged-${crypto.randomUUID()}`;
      fs.writeFileSync(archive, primary, { flag: "wx", mode: 0o600, flush: true });
    }
    if (digest(readProfileFile(filePath)) !== digest(primary)) throw new Error("Profile changed during recovery.");
    writeProfileFile(filePath, backup);
    return archive;
  }

  private persist(): void {
    fs.mkdirSync(path.dirname(this.filePath), { recursive: true, mode: 0o700 });
    const previous = readProfileFile(this.filePath);
    if (digest(previous) !== this.persistedDigest) {
      throw new Error("Profile changed on disk. Reopen Tavi Desktop before saving.");
    }
    const next = Buffer.from(JSON.stringify(this.data, null, 2));
    if (previous?.equals(next)) return;
    // The previous bytes passed validation on load or on a prior save.
    parseProfile(next);
    writeProfileFile(this.filePath + ".bak", previous ?? next);
    writeProfileFile(this.filePath, next);
    this.persistedDigest = digest(next);
  }

  getSettings(): AppSettings {
    return {
      ...this.data.settings,
      externalProviders: [...(this.data.settings.externalProviders || [])],
      recentWorkspaces: [...this.data.settings.recentWorkspaces],
    };
  }

  listExternalProviders(): ExternalApiProvider[] {
    return [...(this.data.settings.externalProviders || [])];
  }

  getExternalProvider(providerId: string): ExternalApiProvider | undefined {
    return (this.data.settings.externalProviders || []).find((p) => p.id === providerId);
  }

  upsertExternalProvider(provider: ExternalApiProvider): ExternalApiProvider[] {
    const prev = this.data.settings.externalProviders || [];
    const idx = prev.findIndex((p) => p.id === provider.id);
    const next = idx >= 0 ? prev.map((p, i) => (i === idx ? provider : p)) : [...prev, provider];
    this.data.settings = { ...this.data.settings, externalProviders: next };
    this.persist();
    return [...next];
  }

  deleteExternalProvider(providerId: string): ExternalApiProvider[] {
    const prev = this.data.settings.externalProviders || [];
    const next = prev.filter((p) => p.id !== providerId);
    if (next.length !== prev.length) {
      this.data.settings = { ...this.data.settings, externalProviders: next };
      this.persist();
    }
    return [...next];
  }

  updateSettings(patch: Partial<AppSettings>): AppSettings {
    this.data.settings = { ...this.data.settings, ...patch };
    this.data.settings.defaultModel = validatedChatModel(this.data.settings.defaultModel);
    this.persist();
    return this.getSettings();
  }

  selectWorkspace(dir: string): string {
    const canonical = canonicalWorkspace(dir);
    const known = this.data.approvedWorkspaces ??= Object.create(null);
    known[dir] = canonical;
    known[canonical] = canonical;
    this.activateWorkspace(canonical);
    return canonical;
  }

  private resolveApprovedWorkspace(dir: string): string {
    if (typeof dir !== "string") throw new Error("Invalid workspace folder");
    const expected = this.data.approvedWorkspaces?.[dir];
    if (!expected || canonicalWorkspace(expected) !== expected) throw new Error("Select this workspace folder in the file picker first");
    return expected;
  }

  activateWorkspace(dir: string): AppSettings {
    const canonical = this.resolveApprovedWorkspace(dir);
    const prev = this.data.settings.recentWorkspaces;
    return this.updateSettings({ workspaceDir: canonical, recentWorkspaces: [canonical, ...prev.filter((d) => d !== canonical)].slice(0, 8) });
  }

  requireActiveWorkspace(requested?: string): string {
    const current = this.resolveApprovedWorkspace(this.data.settings.workspaceDir);
    if (requested !== undefined && this.resolveApprovedWorkspace(requested) !== current) throw new Error("Workspace is not active");
    return current;
  }

  hasGatewayApproval(apiUrl: string, keyPath: string): boolean {
    const origin = new URL(normalizeEndpoint(apiUrl)).origin;
    const approval = this.data.gatewayApproval ?? {
      origin: new URL(defaultSettings().apiUrl).origin,
      keyPath: defaultSettings().keyPath,
    };
    return approval.origin === origin && approval.keyPath === keyPath;
  }

  saveGatewayApproval(apiUrl: string, keyPath: string): void {
    this.data.gatewayApproval = { origin: new URL(normalizeEndpoint(apiUrl)).origin, keyPath };
  }

  getGatewaySettings(): AppSettings {
    const settings = this.getSettings();
    try {
      if (this.hasGatewayApproval(settings.apiUrl, settings.keyPath)) return settings;
    } catch { /* Invalid legacy endpoint. */ }
    return { ...settings, keyPath: "" };
  }

  listThreads(): ChatThread[] {
    return [...this.data.threads].sort((a, b) => b.updatedAt - a.updatedAt);
  }

  getThread(threadId: string): ChatThread | undefined {
    return this.data.threads.find((t) => t.id === threadId);
  }

  createThread(opts?: {
    projectId?: string | null;
    title?: string;
    model?: string;
    effort?: EffortLevel;
  }): ChatThread {
    const now = Date.now();
    const s = this.data.settings;
    const thread: ChatThread = {
      id: `thr_${crypto.randomBytes(8).toString("hex")}`,
      title: opts?.title?.trim() || "New chat",
      projectId: opts?.projectId ?? null,
      model: validatedChatModel(opts?.model || s.defaultModel),
      effort: opts?.effort || s.defaultEffort,
      megaThink: s.megaThink,
      messages: [],
      createdAt: now,
      updatedAt: now,
    };
    this.data.threads.unshift(thread);
    this.persist();
    return thread;
  }

  updateThread(
    threadId: string,
    patch: Partial<Pick<ChatThread, "title" | "projectId" | "model" | "effort" | "megaThink">>,
  ): ChatThread | null {
    const t = this.getThread(threadId);
    if (!t) return null;
    Object.assign(t, patch, { updatedAt: Date.now() });
    t.model = validatedChatModel(t.model);
    this.persist();
    return t;
  }

  forkThread(threadId: string, upToMessageId: string): ChatThread | null {
    const source = this.getThread(threadId);
    if (!source) return null;
    const idx = source.messages.findIndex((m) => m.id === upToMessageId);
    if (idx < 0) return null;
    const now = Date.now();
    const clonedMessages: ChatMessage[] = source.messages.slice(0, idx + 1).map((m) => ({
      ...m,
      id: `msg_${crypto.randomBytes(6).toString("hex")}`,
      attachments: m.attachments ? m.attachments.map((a) => ({ ...a })) : undefined,
      toolCalls: m.toolCalls ? m.toolCalls.map((tc) => ({ ...tc })) : undefined,
      ragCitations: m.ragCitations ? m.ragCitations.map((c) => ({ ...c })) : undefined,
      metrics: m.metrics ? { ...m.metrics } : undefined,
    }));
    const baseTitle = source.title.replace(/\s*\(branch\)\s*$/i, "").trim() || "New chat";
    const forked: ChatThread = {
      id: `thr_${crypto.randomBytes(8).toString("hex")}`,
      title: `${baseTitle.slice(0, 44)} (branch)`,
      projectId: source.projectId,
      forkedFromThreadId: source.id,
      forkedFromMessageId: upToMessageId,
      model: source.model,
      effort: source.effort,
      megaThink: source.megaThink,
      messages: clonedMessages,
      createdAt: now,
      updatedAt: now,
    };
    this.data.threads.unshift(forked);
    this.persist();
    return forked;
  }

  promoteCompareWinner(params: {
    prompt: string;
    answer: string;
    thinking?: string;
    model: string;
    effort: EffortLevel;
    metrics?: MessageMetrics;
    projectId?: string | null;
  }): ChatThread {
    const now = Date.now();
    const title = params.prompt.trim().replace(/\s+/g, " ").slice(0, 56) || "Compare winner";
    const thread: ChatThread = {
      id: `thr_${crypto.randomBytes(8).toString("hex")}`,
      title,
      projectId: params.projectId ?? null,
      model: validatedChatModel(params.model),
      effort: params.effort,
      megaThink: this.data.settings.megaThink,
      messages: [
        {
          id: `msg_${crypto.randomBytes(6).toString("hex")}`,
          role: "user",
          content: params.prompt,
          createdAt: now,
        },
        {
          id: `msg_${crypto.randomBytes(6).toString("hex")}`,
          role: "assistant",
          content: params.answer,
          thinking: params.thinking || undefined,
          model: validatedChatModel(params.model),
          effort: params.effort,
          metrics: params.metrics,
          createdAt: now + 1,
        },
      ],
      createdAt: now,
      updatedAt: now + 1,
    };
    this.data.threads.unshift(thread);
    this.persist();
    return thread;
  }

  deleteThread(threadId: string): boolean {
    const before = this.data.threads.length;
    this.data.threads = this.data.threads.filter((t) => t.id !== threadId);
    if (this.data.threads.length !== before) {
      this.persist();
      return true;
    }
    return false;
  }

  listCodeSessions(): CodeSession[] {
    const items = Array.isArray(this.data.codeSessions) ? this.data.codeSessions : [];
    return [...items].sort((a, b) => b.updatedAt - a.updatedAt);
  }

  getCodeSession(sessionId: string): CodeSession | undefined {
    return (this.data.codeSessions || []).find((s) => s.id === sessionId);
  }

  createCodeSession(opts?: {
    workspaceDir?: string;
    title?: string;
    modelSpec?: string;
    effort?: EffortLevel;
    megaThink?: boolean;
    worktree?: boolean;
    permissionMode?: PermissionMode;
  }): CodeSession {
    const now = Date.now();
    const s = this.data.settings;
    const defaultModelSpec = defaultCodeModelSpec(s.defaultModel);
    const session: CodeSession = {
      id: `code_${crypto.randomBytes(8).toString("hex")}`,
      title: opts?.title?.trim() || "New code chat",
      workspaceDir: opts?.workspaceDir ?? s.workspaceDir ?? "",
      modelSpec: validatedCodeModel(opts?.modelSpec || defaultModelSpec),
      effort: opts?.effort || s.defaultEffort || "high",
      megaThink: opts?.megaThink ?? s.megaThink ?? false,
      worktree: opts?.worktree ?? false,
      permissionMode: opts?.permissionMode || "workspace-write",
      runs: [],
      createdAt: now,
      updatedAt: now,
    };
    this.data.codeSessions = [session, ...(this.data.codeSessions || [])];
    this.persist();
    return session;
  }

  updateCodeSession(
    sessionId: string,
    patch: Partial<
      Pick<
        CodeSession,
        | "title"
        | "workspaceDir"
        | "cliSessionId"
        | "modelSpec"
        | "effort"
        | "megaThink"
        | "worktree"
        | "permissionMode"
        | "runs"
      >
    >,
  ): CodeSession | null {
    const sess = this.getCodeSession(sessionId);
    if (!sess) return null;
    const safePatch: typeof patch = { ...patch };
    if (safePatch.modelSpec !== undefined) safePatch.modelSpec = validatedCodeModel(safePatch.modelSpec);
    if (Array.isArray(safePatch.runs)) {
      safePatch.runs = safePatch.runs.slice(-40).map((r: CodeRunRecord) => ({
        ...r,
        modelSpec: validatedCodeModel(r.modelSpec),
        output: r.output ? r.output.slice(0, 24_000) : "",
        answer: r.answer ? r.answer.slice(0, 64_000) : "",
        tools: Array.isArray(r.tools)
          ? r.tools.slice(-30).map((step) => ({
              ...step,
              output: step.output ? step.output.slice(0, 4_000) : undefined,
            }))
          : [],
      }));
    }
    Object.assign(sess, safePatch, { updatedAt: Date.now() });
    this.persist();
    return sess;
  }

  deleteCodeSession(sessionId: string): boolean {
    const list = this.data.codeSessions || [];
    const before = list.length;
    this.data.codeSessions = list.filter((s) => s.id !== sessionId);
    if (this.data.codeSessions.length !== before) {
      this.persist();
      return true;
    }
    return false;
  }

  appendMessage(threadId: string, msg: ChatMessage): ChatThread | null {
    const t = this.getThread(threadId);
    if (!t) return null;
    t.messages.push(msg.model === undefined ? msg : { ...msg, model: validatedChatModel(msg.model) });
    if (t.title === "New chat" && msg.role === "user" && msg.content.trim()) {
      t.title = msg.content.trim().replace(/\s+/g, " ").slice(0, 56);
    }
    t.updatedAt = Date.now();
    this.persist();
    return t;
  }

  updateMessage(threadId: string, messageId: string, patch: Partial<ChatMessage>): void {
    const t = this.getThread(threadId);
    if (!t) return;
    const m = t.messages.find((item) => item.id === messageId);
    if (!m) return;
    Object.assign(m, patch);
    if (m.model !== undefined) m.model = validatedChatModel(m.model);
    t.updatedAt = Date.now();
    this.persist();
  }

  deleteThreadArtifact(threadId: string, messageId: string, artifactId: string): ChatThread | null {
    const t = this.getThread(threadId);
    if (!t) return null;
    const m = t.messages.find((item) => item.id === messageId);
    if (!m) return t;
    const updated = removeArtifactFromMessageContent(m.content, messageId, artifactId);
    if (updated !== m.content) {
      m.content = updated;
      t.updatedAt = Date.now();
      this.persist();
    }
    return t;
  }

  listProjects(): Project[] {
    return [...this.data.projects].sort((a, b) => b.updatedAt - a.updatedAt);
  }

  getProject(projectId: string): Project | undefined {
    return this.data.projects.find((p) => p.id === projectId);
  }

  createProject(input: { name: string; description: string; systemPrompt: string }): Project {
    const now = Date.now();
    const proj: Project = {
      id: `prj_${crypto.randomBytes(6).toString("hex")}`,
      name: input.name.trim() || "Untitled Project",
      description: input.description.trim(),
      systemPrompt: input.systemPrompt.trim(),
      files: [],
      ragEnabled: true,
      createdAt: now,
      updatedAt: now,
    };
    this.data.projects.unshift(proj);
    this.persist();
    return proj;
  }

  updateProject(
    projectId: string,
    patch: Partial<Pick<Project, "name" | "description" | "systemPrompt" | "ragEnabled" | "folderPath">>,
  ): Project | null {
    const p = this.getProject(projectId);
    if (!p) return null;
    Object.assign(p, patch, { updatedAt: Date.now() });
    this.persist();
    return p;
  }

  deleteProject(projectId: string): boolean {
    const before = this.data.projects.length;
    this.data.projects = this.data.projects.filter((p) => p.id !== projectId);
    for (const t of this.data.threads) {
      if (t.projectId === projectId) {
        t.projectId = null;
      }
    }
    if (this.data.projects.length !== before) {
      this.persist();
      return true;
    }
    return false;
  }

  addProjectFiles(projectId: string, files: Omit<ProjectFile, "id" | "addedAt">[]): Project | null {
    const p = this.getProject(projectId);
    if (!p) return null;
    const now = Date.now();
    for (const f of files) {
      const existingIdx = p.files.findIndex((item) => item.name === f.name);
      if (existingIdx >= 0) {
        p.files[existingIdx] = {
          ...p.files[existingIdx],
          ...f,
          addedAt: now,
        };
      } else {
        p.files.push({
          ...f,
          id: `pf_${crypto.randomBytes(5).toString("hex")}`,
          addedAt: now,
        });
      }
    }
    p.updatedAt = now;
    this.persist();
    return p;
  }

  removeProjectFile(projectId: string, fileId: string): Project | null {
    const p = this.getProject(projectId);
    if (!p) return null;
    p.files = p.files.filter((f) => f.id !== fileId);
    p.updatedAt = Date.now();
    this.persist();
    return p;
  }

  listSideQuestions(workspaceDir: string): SideQuestionRecord[] {
    const all = this.data.sideQuestions || [];
    return all
      .filter((q) => !workspaceDir || q.workspaceDir === workspaceDir)
      .sort((a, b) => b.createdAt - a.createdAt);
  }

  upsertSideQuestion(rec: SideQuestionRecord): SideQuestionRecord {
    rec = { ...rec, model: validatedChatModel(rec.model) };
    const all = this.data.sideQuestions || [];
    const idx = all.findIndex((q) => q.id === rec.id);
    if (idx >= 0) all[idx] = rec;
    else all.unshift(rec);
    this.data.sideQuestions = all.slice(0, 60);
    this.persist();
    return rec;
  }

  deleteSideQuestion(id: string, workspaceDir?: string): boolean {
    const all = this.data.sideQuestions || [];
    const next = all.filter((q) => q.id !== id || (workspaceDir !== undefined && q.workspaceDir !== workspaceDir));
    if (next.length === all.length) return false;
    this.data.sideQuestions = next;
    this.persist();
    return true;
  }

  listWorkspaceNotes(workspaceDir: string): WorkspaceArtifactEntry[] {
    return (this.data.workspaceNotes || [])
      .filter((n) => n.workspaceDir === workspaceDir)
      .sort((a, b) => b.updatedAt - a.updatedAt)
      .map((n) => ({
        id: n.id,
        title: n.title,
        relPath: `notes/${n.title}.md`,
        source: "note" as const,
        updatedAt: n.updatedAt,
        content: n.content,
      }));
  }

  addWorkspaceNote(workspaceDir: string, title: string, content: string): WorkspaceArtifactEntry {
    const note: StoredNote = {
      id: `note_${crypto.randomBytes(6).toString("hex")}`,
      workspaceDir,
      title: title.trim() || "Untitled Note",
      content,
      updatedAt: Date.now(),
    };
    this.data.workspaceNotes = [note, ...(this.data.workspaceNotes || [])].slice(0, 40);
    this.persist();
    return {
      id: note.id,
      title: note.title,
      relPath: `notes/${note.title}.md`,
      source: "note",
      updatedAt: note.updatedAt,
      content: note.content,
    };
  }

  deleteWorkspaceNote(id: string, workspaceDir?: string): boolean {
    const all = this.data.workspaceNotes || [];
    const next = all.filter((n) => n.id !== id || (workspaceDir !== undefined && n.workspaceDir !== workspaceDir));
    if (next.length === all.length) return false;
    this.data.workspaceNotes = next;
    this.persist();
    return true;
  }

  compactThread(
    threadId: string,
    summaryText: string,
    keepRecent = 4,
  ): { thread: ChatThread | null; compactedCount: number; beforeTokens: number; afterTokens: number } {
    const t = this.getThread(threadId);
    if (!t) {
      return { thread: null, compactedCount: 0, beforeTokens: 0, afterTokens: 0 };
    }
    const beforeTokens = estimateChatMessagesTokens(t.messages);
    if (t.messages.length <= 2) {
      return { thread: t, compactedCount: 0, beforeTokens, afterTokens: beforeTokens };
    }
    const clampedKeep = Math.max(1, Math.min(keepRecent, t.messages.length - 2));
    const splitAt = t.messages.length - clampedKeep;
    const older = t.messages.slice(0, splitAt);
    const recent = t.messages.slice(splitAt);
    const previousCompacted = older.reduce((acc, m) => acc + (m.isCompactSummary ? (m.compactedCount || 1) : 1), 0);

    const summaryMsg: ChatMessage = {
      id: `msg_cmp_${crypto.randomBytes(6).toString("hex")}`,
      role: "assistant",
      content: summaryText.trim(),
      isCompactSummary: true,
      compactedCount: previousCompacted,
      createdAt: Date.now(),
    };

    t.messages = [summaryMsg, ...recent];
    t.updatedAt = Date.now();
    this.persist();
    const afterTokens = estimateChatMessagesTokens(t.messages);
    return {
      thread: t,
      compactedCount: previousCompacted,
      beforeTokens,
      afterTokens,
    };
  }

  listAutomations(workspaceDir?: string): AutomationRule[] {
    const all = this.data.automations || [];
    const filtered = workspaceDir ? all.filter((r) => r.workspaceDir === workspaceDir) : all;
    return [...filtered].sort((a, b) => b.updatedAt - a.updatedAt);
  }

  getAutomation(id: string): AutomationRule | undefined {
    return (this.data.automations || []).find((r) => r.id === id);
  }

  upsertAutomation(input: AutomationRuleInput): AutomationRule {
    const now = Date.now();
    const all = this.data.automations || [];
    const existing = input.id ? all.find((r) => r.id === input.id) : undefined;
    const intervalMinutes = Math.max(1, Math.min(10_080, Math.round(Number(input.intervalMinutes) || 60)));
    const enabled = input.enabled ?? existing?.enabled ?? false;
    const rule: AutomationRule = {
      id: existing?.id || `auto_${crypto.randomBytes(6).toString("hex")}`,
      name: input.name.trim().slice(0, 120) || "Local Automation",
      workspaceDir: input.workspaceDir,
      kind: input.kind === "shell" ? "shell" : "agent",
      prompt: input.prompt.trim().slice(0, 16_000),
      intervalMinutes,
      modelSpec: validatedCodeModel(input.modelSpec || existing?.modelSpec || ""),
      permissionMode: input.permissionMode || existing?.permissionMode || "workspace-write",
      enabled,
      lastRunAt: existing?.lastRunAt,
      nextRunAt: enabled ? now + intervalMinutes * 60_000 : undefined,
      lastStatus: existing?.lastStatus,
      runs: existing?.runs || [],
      createdAt: existing?.createdAt || now,
      updatedAt: now,
    };
    const next = existing ? all.map((r) => (r.id === rule.id ? rule : r)) : [rule, ...all];
    this.data.automations = next.slice(0, 50);
    this.persist();
    return rule;
  }

  deleteAutomation(id: string): boolean {
    const all = this.data.automations || [];
    const next = all.filter((r) => r.id !== id);
    if (next.length === all.length) return false;
    this.data.automations = next;
    this.persist();
    return true;
  }

  recordAutomationRun(
    id: string,
    patch: {
      lastStatus: "running" | "done" | "error";
      lastRunAt?: number;
      nextRunAt?: number;
      runLog?: AutomationRunLog;
    },
  ): AutomationRule | null {
    const rule = this.getAutomation(id);
    if (!rule) return null;
    rule.lastStatus = patch.lastStatus;
    if (patch.lastRunAt !== undefined) rule.lastRunAt = patch.lastRunAt;
    if (patch.nextRunAt !== undefined) rule.nextRunAt = patch.nextRunAt;
    if (patch.runLog) {
      rule.runs = [patch.runLog, ...(rule.runs || [])].slice(0, 10);
    }
    rule.updatedAt = Date.now();
    this.persist();
    return rule;
  }
}
