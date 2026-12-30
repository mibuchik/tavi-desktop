import { describe, expect, it } from "vitest";
import { RoundEvents, busy, emptySlot, updateSlot } from "../src/lib/arena";
import { adjacentStop, chatMap } from "../src/lib/chatMap";
import { getStrings } from "../src/lib/i18n";
import { OFFICIAL_TAVI_MODELS } from "../src/lib/modelCatalog";
import { BUILTIN_MODELS, codeModelSpec, selectBuiltin } from "../src/lib/modelSelection";
import { projectFiles } from "../src/lib/projectFiles";
import { elapsed, filmstrip, runHistory } from "../src/lib/runHistory";
import type { ChatThread, CodeFileNode, CodeRunRecord, CompareStreamEvent } from "../src/lib/types";
import { displayName, filterCommands, folderName, isLightTheme, nextAppearance } from "../src/lib/workspace";

const t = getStrings("ru");
function thread(id: string, count: number, parent?: string, pivot = 1): ChatThread {
  return {
    id, title: id, projectId: null, model: "local", effort: "high", megaThink: false,
    forkedFromThreadId: parent, forkedFromMessageId: parent && parent + pivot,
    createdAt: 1, updatedAt: 2, messages: Array.from({ length: count }, (_, i) => ({
      id: id + i, role: i % 2 ? "assistant" : "user", createdAt: i, content: "message " + i,
    })),
  };
}

describe("conversation map", () => {
  it("starts from any branch, pairs turns and connects through regenerated message IDs", () => {
    const main = thread("a", 6);
    const side = thread("b", 5, "a");
    const other = thread("c", 4, "a");
    const leaf = thread("d", 4, "b", 3);
    const lanes = chatMap([side, leaf, other, main, thread("e", 6)], leaf);
    expect(lanes.map((l) => l.thread.id)).toEqual(["a", "b", "c", "d"]);
    expect(lanes[1].from).toBe(lanes[0].stops[0]);
    expect(lanes[1].stops[0].question?.id).toBe("b2");
    expect(lanes[1].stops[1].answer).toBeUndefined();
    expect(lanes[3].from).toBe(lanes[1].stops[0]);
    expect(lanes[3].stops).toMatchObject([{ forkOnly: true, answer: { id: "d3" } }]);
    expect(adjacentStop(lanes, lanes[1].stops[0], "ArrowUp")).toBe(lanes[0].stops[0]);
    expect(adjacentStop(lanes, lanes[1].stops[0], "ArrowLeft")).toBe(lanes[0].stops[1]);
    expect(adjacentStop(lanes, lanes[1].stops[0], "End")).toBe(lanes[1].stops[1]);
    expect(adjacentStop(lanes, lanes[0].stops[0], "ArrowLeft")).toBe(lanes[0].stops[0]);
  });

  it("keeps a fork after the user's question and a stand-alone answer addressable", () => {
    const main = thread("a", 4);
    const side = thread("b", 2, "a", 0);
    const lanes = chatMap([main, side], main);
    expect(lanes[1].stops[0]).toMatchObject({ answer: { id: "b1" }, row: 1, lane: 1 });
    expect(lanes[1].stops[0].question).toBeUndefined();
  });

  it("does not connect mismatched or missing history, nor loop forever on cyclic data", () => {
    const main = thread("a", 4);
    const side = thread("b", 2, "a");
    expect(chatMap([side], side)[0].from).toBeUndefined();
    main.messages[1].createdAt += 50;
    expect(chatMap([main, side], side).map((l) => l.thread.id)).toEqual(["b"]);
    main.messages[1].createdAt = side.messages[1].createdAt;
    main.forkedFromThreadId = "b";
    main.forkedFromMessageId = "b1";
    expect(chatMap([main, side], side)).toHaveLength(2);
    expect(chatMap([], thread("empty", 0))).toEqual([]);
  });
});

describe("agent timeline", () => {
  const run: CodeRunRecord = {
    id: "r", prompt: "find", modelSpec: "local", effort: "advanced", megaThink: false,
    continueSession: false, worktree: false, files: [], answer: "", thinking: [], thinkingMs: 0,
    tools: [{ id: "t", tool: "read", status: "running", input: { filePath: "readme.md" } }],
    status: "running", output: "trace", startedAt: 10,
  };

  it("does not turn streamed tool logs into a result, modify tools or infer a file", () => {
    const original = structuredClone(run);
    expect(runHistory(run, t)).toMatchObject([
      { kind: "task", label: "find" }, { kind: "tool", state: "running", label: "readme.md" },
    ]);
    const tool = { ...run.tools[0], title: "Search", input: { unrelated: "hidden" } };
    expect(runHistory({ ...run, tools: [tool] }, t)[1].label).toBe("Search");
    expect(run).toEqual(original);
  });

  it("presents rollback and failure in time order", () => {
    const done = runHistory({
      ...run, checkpointId: "pre", rolledBackAt: 200, finishedAt: 80,
      status: "error", errorText: "not found", tools: [{ ...run.tools[0], status: "error" }],
    }, t);
    expect(done.map((step) => step.kind)).toEqual(["task", "checkpoint", "tool", "result"]);
    expect(done[1].label).toBe(t.undoRolledBackBadge);
    expect(done.at(-1)).toMatchObject({ label: "not found", state: "error", duration: 70 });
    expect(elapsed(-1, t)).toBe("");
    expect(elapsed(NaN, t)).toBe("");
    expect(elapsed(1200, t)).toContain("1.2");
  });

  it("keeps the endpoints and monotonic positions for long runs", () => {
    expect(filmstrip(0)).toEqual([]);
    expect(filmstrip(1)).toEqual([0]);
    const samples = filmstrip(10350);
    expect(samples[0]).toBe(0);
    expect(samples.at(-1)).toBe(10349);
    expect(new Set(samples).size).toBe(80);
    expect(samples).toEqual([...samples].sort((a, b) => a - b));
  });
});

describe("model menu and /model", () => {
  it("shares three public labels across the catalog, menu, /model and Code", () => {
    const models = [
      { value: "xallbi-nam", label: "Thread 1" },
      { value: "xallbi-ion", label: "Dabl 1" },
      { value: "xallmi-lem", label: "Fimno 1" },
    ];
    expect(BUILTIN_MODELS).toEqual(models);
    expect(OFFICIAL_TAVI_MODELS.map(({ id, name }) => ({ value: id, label: name }))).toEqual(models);
    for (const { value, label } of models) {
      for (const input of [label, label.split(" ")[0], label.toLowerCase().replace(" ", "-"), value.split("-")[1]]) {
        expect(selectBuiltin(input, "ext_x/provider", "chat")).toBe(value);
        expect(selectBuiltin(input, "ext_x/provider", "code")).toBe(codeModelSpec(value));
      }
    }
    for (const input of ["xallmi-missing", "xallbi-unknown", codeModelSpec("xallmi-missing")]) {
      expect(selectBuiltin(input, "xallbi-ion", "chat")).toBe("xallbi-ion");
      expect(selectBuiltin(input, "ext_x/provider", "code")).toBe("ext_x/provider");
    }
  });

  it("uses the published Aperfold repositories and matching GGUF filenames", () => {
    expect(OFFICIAL_TAVI_MODELS.map(({ hfRepo, filename }) => [hfRepo, filename])).toEqual([
      ["Aperfold/Thread-1-73B-GGUF", "thread-1-73b.gguf"],
      ["Aperfold/Dabl-1-GGUF", "dabl-1-IQ4_XS.gguf"],
      ["Aperfold/Fimno-1-9B-GGUF", "fimno-1-Q4_K_M.gguf"],
    ]);
    const thread = OFFICIAL_TAVI_MODELS[0];
    expect(thread.family).toContain("Qwen4");
    expect(thread.llamaCmd).toContain("--port 11435");
    expect(thread.llamaCmd).toContain("XALL_NAM_MOD_STRIDE=0 ");
    expect(thread.sha256).toBe("b20dadfd4b0a3779f8f941bc82d885efbc1cc15fdb91de6e0277f4384fdf30da");
    expect(thread.sizeBytes).toBe(24_310_544_320);
    expect(thread.ollamaCmd).toBeUndefined();
    expect(OFFICIAL_TAVI_MODELS[0].llamaCmd).toContain("--reasoning-format auto");
    expect(OFFICIAL_TAVI_MODELS.slice(1).map((item) => item.ollamaCmd)).toEqual([
      "ollama run hf.co/Aperfold/Dabl-1-GGUF:IQ4_XS",
      "ollama run hf.co/Aperfold/Fimno-1-9B-GGUF:Q4_K_M",
    ]);
    for (const { filename, hfRepo, downloadUrl, llamaCmd, sha256 } of OFFICIAL_TAVI_MODELS) {
      expect(downloadUrl).toBe(`https://huggingface.co/${hfRepo}/resolve/main/${filename}?download=true`);
      expect(llamaCmd).toContain(filename);
      expect(sha256).toMatch(/^[0-9a-f]{64}$/);
    }
  });

  it("keeps the model cycle in sync and labels every choice in both languages", () => {
    const last = BUILTIN_MODELS.length - 1;
    BUILTIN_MODELS.forEach(({ value }, i) => {
      const prev = BUILTIN_MODELS[i === 0 ? last : i - 1].value;
      expect(selectBuiltin("", prev, "chat")).toBe(value);
      expect(selectBuiltin(" ", codeModelSpec(prev), "code")).toBe(codeModelSpec(value));
      expect(getStrings("ru").modelDescriptions[value]).toMatch(/токенов/);
      expect(getStrings("en").modelDescriptions[value]).toMatch(/tokens/);
    });
  });

  it("selects Thread 1 by legacy IDs and leaves unknown names alone", () => {
    for (const name of ["NaM", "73B", "MoA", "xallbi-nam", "XaLLbi NaM", "xall-turbo/xallbi-nam:latest"]) {
      expect(selectBuiltin(name, "xallmi-lem", "chat")).toBe("xallbi-nam");
      expect(selectBuiltin(name, "ext_x/provider", "code")).toBe("tavi-turbo/xallbi-nam:latest");
    }
    expect(selectBuiltin("auto", "xallmi-lem", "chat")).toBe("xall-auto");
    for (const input of ["auto", "unknown", "company", "extension", "xallbi-name"]) {
      expect(selectBuiltin(input, "ext_x/provider", "code")).toBe("ext_x/provider");
    }
  });
});

describe("workspace navigation", () => {
  it("prefers a full title, then a prefix, then all words across fields", () => {
    const items = ["notes", "Проект ёж", "Ёжик", "ёж"].map((title) => ({ title, detail: "еж", keywords: "code" }));
    expect(filterCommands(items, " ЕЖ ")).toEqual([...items].reverse());
    expect(filterCommands(items, "CODE проект")).toEqual([items[1]]);
    expect(filterCommands(items, "    ")).toBe(items);
    expect(filterCommands(items, "nothing")).toHaveLength(0);
    expect(displayName("New code chat", t)).toBe(t.newCodeChat);
    expect(folderName("C:\\Projects\\Tavi\\")).toBe("Tavi");
    expect(folderName("/")).toBe("/");
  });

  it("honors system light mode and restores a selected dark palette", () => {
    expect(nextAppearance("system", false)).toBe("warm-paper");
    expect(nextAppearance("system", true)).toBe("warm-charcoal");
    expect(nextAppearance("warm-paper", false, "linear-graphite")).toBe("linear-graphite");
    expect(isLightTheme("warm-charcoal", true)).toBe(false);
    expect(isLightTheme("warm-paper", false)).toBe(true);
  });

  it("prioritizes real edits, normalizes Git separators without changing the attached path", () => {
    const file = (relPath: string): CodeFileNode => ({
      name: folderName(relPath), path: "/repo/" + relPath, relPath, isDir: false,
    });
    const tree = [
      file("junk.png"), file(".env.json"), file("package-lock.json"), file("README"), file("index.js"),
      { ...file("src"), isDir: true, children: [file("src\\foo.ts"), file("src/bar.ts")] },
    ];
    const files = projectFiles(tree, {
      branch: "main", isGitRepo: true, statusLines: [], diff: "", totalAdded: 1, totalRemoved: 0,
      files: [{ path: "src/foo.ts", added: 1, removed: 0, diff: "", status: "M" }],
    });
    expect(files.map((f) => f.path)).toEqual(["src\\foo.ts", "README", "index.js", "src/bar.ts"]);
    expect(files[0].change?.added).toBe(1);
    expect(projectFiles(Array.from({ length: 10 }, (_, i) => file(i + ".ts")), null)).toHaveLength(5);
    expect(projectFiles([], null)).toEqual([]);
  });
});

describe("arena", () => {
  const delta: CompareStreamEvent = { compareId: "r", slot: "b", type: "text_delta", delta: "hello" };
  it("buffers early IPC events and isolates rounds after restart and stop", () => {
    const events: CompareStreamEvent[] = [];
    const gate = new RoundEvents((event) => events.push(event));
    gate.start();
    gate.receive({ ...delta, compareId: "old" });
    gate.receive(delta);
    expect(events).toHaveLength(0);
    gate.bind("r");
    gate.receive({ ...delta, type: "done" });
    gate.start();
    gate.receive(delta);
    gate.bind("next");
    gate.stop();
    gate.receive({ ...delta, compareId: "next" });
    expect(events.map((e) => e.type)).toEqual(["text_delta", "done"]);
  });

  it("ignores stale output after finalization", () => {
    const streaming = updateSlot({ ...emptySlot, status: "queued" }, delta);
    expect(busy(streaming)).toBe(true);
    const done = updateSlot(streaming, { ...delta, type: "done" });
    expect(done.content).toBe("hello");
    expect(busy(done)).toBe(false);
    expect(updateSlot(done, delta)).toBe(done);
    expect(updateSlot({ ...streaming, status: "stopped" }, delta).content).toBe("hello");
  });
});
