import type { CodeRunRecord, CodeRunToolStep } from "./types";
import type { UiStrings } from "./i18n";

export type RunFrame = {
  kind: "task" | "checkpoint" | "tool" | "result";
  state: "running" | "done" | "error";
  title: string;
  label?: string;
  tool?: CodeRunToolStep;
  duration?: number;
};

function hint(step: CodeRunToolStep) {
  // Only show input that was recorded for this tool. No shell parsing, file
  // reads or assumptions about what changed on disk.
  for (const key of ["filePath", "file_path", "path", "command", "query", "pattern", "url"]) {
    const value = step.input?.[key];
    if (typeof value === "string" && value.trim()) return value;
  }
  if (step.title && step.title !== step.tool) return step.title;
}

export function runHistory(run: CodeRunRecord, t: UiStrings): RunFrame[] {
  const frames: RunFrame[] = [
    { kind: "task", title: t.playback.prompt, state: "done", label: run.prompt },
  ];
  if (run.checkpointId) {
    frames.push({
      kind: "checkpoint", title: t.playback.checkpoint, state: "done",
      label: run.rolledBackAt ? t.undoRolledBackBadge : run.checkpointId,
    });
  }
  for (const tool of run.tools) {
    frames.push({
      kind: "tool", title: tool.tool, tool, label: hint(tool), duration: tool.durationMs,
      state: tool.status === "completed" ? "done" : tool.status,
    });
  }
  if (run.status !== "running" || run.answer || run.errorText || (!run.tools.length && run.output)) {
    frames.push({
      kind: "result", title: run.status === "error" ? t.codeFailedBadge : t.playback.result,
      state: run.status, label: run.errorText || run.answer || run.output,
      duration: run.finishedAt ? run.finishedAt - run.startedAt : undefined,
    });
  }
  return frames;
}

export function elapsed(ms: number | undefined, t: UiStrings) {
  if (ms == null || !Number.isFinite(ms) || ms < 0) return "";
  return ms < 1000 ? Math.round(ms) + " ms" : (ms / 1000).toFixed(1) + " " + t.playback.seconds;
}

// The filmstrip samples long runs to bound DOM work. Every step can still be
// selected exactly through the native range or the list.
export function filmstrip(length: number, limit = 80) {
  const n = Math.min(length, limit);
  return Array.from({ length: n }, (_, i) => n < 2 ? 0 : Math.round(i * (length - 1) / (n - 1)));
}
