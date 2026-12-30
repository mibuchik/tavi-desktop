import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { DesktopStore } from "../electron/store";

const tmpDirs: string[] = [];

function makeTempStore(): DesktopStore {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "tavi-desktop-store-"));
  tmpDirs.push(dir);
  return new DesktopStore(path.join(dir, "state.json"));
}

afterEach(() => {
  while (tmpDirs.length > 0) {
    const d = tmpDirs.pop()!;
    fs.rmSync(d, { recursive: true, force: true });
  }
});

describe("DesktopStore", () => {
  it.each(["{", "{}", '{"version":1,"settings":{}}', '{"version":1,"settings":{},"threads":{}}', '{"version":2,"settings":{}}'])(
    "blocks a damaged profile without overwriting the original (%s)", (contents) => {
      const { filePath } = makeTempStore();
      fs.writeFileSync(filePath, contents);
      expect(() => new DesktopStore(filePath)).toThrow(/profile/i);
      expect(fs.readFileSync(filePath, "utf8")).toBe(contents);
    },
  );

  it("retains a validated backup and archives damaged bytes only on explicit recovery", () => {
    const store = makeTempStore();
    const { filePath } = store;
    const thread = store.createThread();
    store.appendMessage(thread.id, { id: "save", role: "user", content: "keep me", createdAt: 1 });
    const previous = fs.readFileSync(filePath, "utf8");
    store.createThread();
    expect(fs.readFileSync(filePath + ".bak", "utf8")).toBe(previous);
    expect(fs.statSync(filePath + ".bak").mode & 0o777).toBe(0o600);
    fs.writeFileSync(filePath, "broken");
    expect(() => new DesktopStore(filePath)).toThrow(/profile/i);
    expect(fs.readFileSync(filePath, "utf8")).toBe("broken");
    const archived = DesktopStore.restoreBackup(filePath);
    expect(fs.readFileSync(archived!, "utf8")).toBe("broken");
    expect(fs.readFileSync(filePath + ".bak", "utf8")).toBe(previous);
    const recovered = new DesktopStore(filePath);
    expect(recovered.getThread(thread.id)?.messages[0].content).toBe("keep me");
    expect(() => DesktopStore.restoreBackup(filePath)).toThrow();
  });

  it("preserves a missing primary and refuses a damaged backup", () => {
    const store = makeTempStore();
    store.createThread();
    const { filePath } = store;
    fs.unlinkSync(filePath);
    expect(() => new DesktopStore(filePath)).toThrow(/profile/i);
    fs.writeFileSync(filePath + ".bak", "bad backup");
    expect(() => DesktopStore.restoreBackup(filePath)).toThrow();
    expect(fs.existsSync(filePath)).toBe(false);
    expect(fs.readFileSync(filePath + ".bak", "utf8")).toBe("bad backup");
  });

  it("does not rotate an external change or overwrite it with a stale session", () => {
    const first = makeTempStore();
    first.createThread();
    const other = new DesktopStore(first.filePath);
    first.createThread();
    const saved = fs.readFileSync(first.filePath, "utf8");
    const backup = fs.readFileSync(first.filePath + ".bak", "utf8");
    expect(() => other.updateSettings({ language: "en" })).toThrow(/changed/i);
    expect(fs.readFileSync(first.filePath, "utf8")).toBe(saved);
    expect(fs.readFileSync(first.filePath + ".bak", "utf8")).toBe(backup);
  });

  it("migrates unsupported built-in metadata on open without losing messages, runs or external IDs", () => {
    const store = makeTempStore();
    const model = "xallmi-missing";
    const modelSpec = "xall-turbo/xallbi-unknown:latest#high";
    const supportedSpec = "tavi-turbo/xallmi-lem:latest";
    const external = "ext:ext_custom:xallmi-missing";
    const messages = [
      { id: "question", role: "user", content: model, createdAt: 1 },
      { id: "answer", role: "assistant", model, content: "saved answer", createdAt: 2 },
      { id: "remote", role: "assistant", model: external, content: "saved external", createdAt: 3 },
    ];
    const thread = store.createThread();
    const code = store.createCodeSession();
    const prev = JSON.parse(fs.readFileSync(store.filePath, "utf8"));
    prev.settings.defaultModel = model;
    Object.assign(prev.threads[0], { model, messages });
    Object.assign(prev.codeSessions[0], {
      modelSpec,
      runs: [{ id: "run", modelSpec, status: "done", answer: "Do not change" }],
    });
    prev.sideQuestions = [{ model, workspaceDir: "", answer: "saved" }];
    prev.automations = [{ modelSpec, workspaceDir: "", runs: [] }];
    fs.writeFileSync(store.filePath, JSON.stringify(prev));

    const reloaded = new DesktopStore(store.filePath);
    const saved = JSON.parse(fs.readFileSync(store.filePath, "utf8"));
    expect(saved.settings.defaultModel).toBe("xallmi-lem");
    expect(saved.threads[0].messages).toEqual([messages[0], { ...messages[1], model: "xallmi-lem" }, messages[2]]);
    expect(saved.codeSessions[0].runs[0]).toEqual({ ...prev.codeSessions[0].runs[0], modelSpec: supportedSpec });
    expect(saved.automations[0].modelSpec).toBe(supportedSpec);
    expect(saved.sideQuestions[0]).toEqual({ ...prev.sideQuestions[0], model: "xallmi-lem" });
    expect(reloaded.createThread().model).toBe("xallmi-lem");
    expect(reloaded.getThread(thread.id)?.model).toBe("xallmi-lem");
    expect(reloaded.forkThread(thread.id, "answer")?.model).toBe("xallmi-lem");
    expect(reloaded.getCodeSession(code.id)?.modelSpec).toBe(supportedSpec);
  });

  it("validates new metadata but preserves supported, automatic and external choices", () => {
    const store = makeTempStore();
    expect(store.updateSettings({ defaultModel: "xallbi-unknown" }).defaultModel).toBe("xallmi-lem");
    for (const id of ["xallbi-nam-73b:latest", "xall-ion", "xall-lem#high", "xall-fast", "ext:custom:xallbi-invalid"]) {
      expect(store.createThread({ model: id }).model).toBe(id);
    }
    const thread = store.createThread({ model: "xall-auto" });
    expect(thread.model).toBe("xall-auto");
    expect(store.updateThread(thread.id, { model: "xallmi-invalid" })?.model).toBe("xallmi-lem");
    expect(store.createCodeSession({ modelSpec: "ext_custom/xallmi-invalid" }).modelSpec).toBe("ext_custom/xallmi-invalid");
    expect(store.createCodeSession({ modelSpec: "ollama/command-r" }).modelSpec).toBe("ollama/command-r");
    expect(store.createCodeSession({ modelSpec: "xall-turbo/xallbi-nam:latest" }).modelSpec).toBe("xall-turbo/xallbi-nam:latest");
  });

  it("persists threads, auto-titles on first user message, and reloads cleanly", () => {
    const store = makeTempStore();
    const thread = store.createThread({ model: "xallmi-lem", effort: "high" });
    expect(thread.title).toBe("New chat");

    store.appendMessage(thread.id, {
      id: "m1",
      role: "user",
      content: "Explain single-GPU request queuing in FastAPI",
      createdAt: Date.now(),
    });

    const reloaded = new DesktopStore(store.filePath);
    const loadedThread = reloaded.getThread(thread.id);
    expect(loadedThread).toBeDefined();
    expect(loadedThread?.title).toBe("Explain single-GPU request queuing in FastAPI");
    expect(loadedThread?.messages).toHaveLength(1);

    const mode = fs.statSync(store.filePath).mode & 0o777;
    expect(mode).toBe(0o600);
  });

  it("manages projects, knowledge files, and unlinks deleted projects from threads", () => {
    const store = makeTempStore();
    const proj = store.createProject({
      name: "Core Engine",
      description: "Gateway specs",
      systemPrompt: "Be strict.",
    });
    const withFiles = store.addProjectFiles(proj.id, [
      { name: "spec.md", content: "# Spec", size: 6 },
    ]);
    expect(withFiles?.files).toHaveLength(1);

    const thr = store.createThread({ projectId: proj.id });
    expect(thr.projectId).toBe(proj.id);

    expect(store.deleteProject(proj.id)).toBe(true);
    expect(store.getThread(thr.id)?.projectId).toBeNull();
  });

  it("defaults workspaceDir to empty string, migrates legacy homedir default, and manages workspace artifacts", () => {
    const store = makeTempStore();
    expect(store.getSettings().workspaceDir).toBe("");

    // Workspace notes / artifacts lifecycle
    const note = store.addWorkspaceNote("/tmp/demo-proj", "Auth Plan", "# Plan\n- Step 1");
    expect(store.listWorkspaceNotes("/tmp/demo-proj")).toHaveLength(1);
    expect(store.listWorkspaceNotes("/tmp/other-proj")).toHaveLength(0);
    expect(store.deleteWorkspaceNote(note.id)).toBe(true);
    expect(store.listWorkspaceNotes("/tmp/demo-proj")).toHaveLength(0);

    // Legacy homedir default migrates cleanly when recentWorkspaces is empty
    const legacyDir = fs.mkdtempSync(path.join(os.tmpdir(), "tavi-desktop-legacy-"));
    tmpDirs.push(legacyDir);
    const legacyFile = path.join(legacyDir, "state.json");
    fs.writeFileSync(
      legacyFile,
      JSON.stringify({
        version: 1,
        settings: { workspaceDir: os.homedir(), recentWorkspaces: [] },
        projects: [],
        threads: [],
      }),
      "utf-8",
    );
    const migrated = new DesktopStore(legacyFile);
    expect(migrated.getSettings().workspaceDir).toBe("");
  });

  it("persists CodeSession chat history, cliSessionId, and sanitizes stale running entries on reload", () => {
    const store = makeTempStore();
    const sess = store.createCodeSession({ workspaceDir: "/tmp/proj-a", title: "Fix auth bug" });
    expect(sess.title).toBe("Fix auth bug");
    expect(sess.workspaceDir).toBe("/tmp/proj-a");

    store.updateCodeSession(sess.id, {
      cliSessionId: "ses_xyz789",
      runs: [
        {
          id: "run_1",
          prompt: "Check auth",
          modelSpec: "xall-turbo/xallmi-lem:latest",
          effort: "high",
          megaThink: false,
          continueSession: false,
          worktree: false,
          files: [],
          answer: "Done",
          thinking: [],
          thinkingMs: 0,
          tools: [],
          output: "",
          status: "done",
          exitCode: 0,
          startedAt: 1000,
          finishedAt: 2000,
        },
        {
          id: "run_stale",
          prompt: "Interrupted run",
          modelSpec: "xall-turbo/xallmi-lem:latest",
          effort: "high",
          megaThink: false,
          continueSession: true,
          worktree: false,
          files: [],
          answer: "",
          thinking: [],
          thinkingMs: 0,
          tools: [],
          output: "",
          status: "running",
          startedAt: 3000,
        },
      ],
    });

    const reloaded = new DesktopStore(store.filePath);
    const loaded = reloaded.getCodeSession(sess.id);
    expect(loaded?.cliSessionId).toBe("ses_xyz789");
    expect(loaded?.runs).toHaveLength(2);
    expect(loaded?.runs[0].status).toBe("done");
    expect(loaded?.runs[1].status).toBe("error");

    expect(reloaded.deleteCodeSession(sess.id)).toBe(true);
    expect(reloaded.listCodeSessions()).toHaveLength(0);
  });
});
