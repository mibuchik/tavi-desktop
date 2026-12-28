import {
  ArrowUpRight, Check, ChevronLeft, ChevronRight, CircleAlert, Clapperboard, Clock3, FileText,
  GitCommitHorizontal, ListChecks, MessageSquare, Pause, Play, ChevronDown, ChevronUp, FastForward, SquareTerminal, Wrench, X,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { elapsed, filmstrip, runHistory, type RunFrame } from "../lib/runHistory";
import type { UiStrings } from "../lib/i18n";
import type { CodeRunRecord } from "../lib/types";

interface Props {
  t: UiStrings;
  runs: CodeRunRecord[];
  onJump: (id: string, frame: RunFrame) => void;
}

const pad = (num: number) => String(num + 1).padStart(2, "0");

function icon(frame: RunFrame) {
  if (frame.kind === "task") return MessageSquare;
  if (frame.kind === "checkpoint") return GitCommitHorizontal;
  if (frame.kind === "result") return frame.state === "error" ? CircleAlert : ListChecks;
  if (/^(shell|bash|terminal|exec|run_command)$/i.test(frame.title)) return SquareTerminal;
  if (/^(read|write|edit|patch|apply_patch)$/i.test(frame.title)) return FileText;
  return Wrench;
}

function FrameBody({ run, frame, t }: { run: CodeRunRecord; frame: RunFrame; t: UiStrings }) {
  const copy = t.playback;
  const item = frame.tool;
  if (item) {
    return (
      <div className="replay-console">
        {item.input && <>
          <h4>{copy.input}</h4>
          <pre>{JSON.stringify(item.input, null, 2)}</pre>
        </>}
        <h4>{copy.output}</h4>
        <pre>{item.output || (item.status === "running" ? copy.live : copy.empty)}</pre>
      </div>
    );
  }
  if (frame.kind === "checkpoint") {
    return (
      <div className="replay-snapshot">
        <GitCommitHorizontal size={38} />
        <code>{run.checkpointId}</code>
        {run.rolledBackAt && <span>{t.undoRolledBackBadge}</span>}
      </div>
    );
  }
  return (
    <>
      <p>{frame.label || (run.status === "running" ? copy.live : copy.empty)}</p>
      {frame.kind === "task" && run.files.length > 0 && <>
        <h4>{copy.attached}</h4>
        {run.files.map((file) => <code className="replay-file" key={file}><FileText size={13} />{file}</code>)}
      </>}
    </>
  );
}

// With no explicit selection the strip follows the newest event. Selecting
// a step pins its identity, even while the agent appends tools and results.
function identity(frame: RunFrame) {
  return frame.tool ? "tool-" + frame.tool.id : frame.kind;
}

export function RunHistory({ t, runs, onJump }: Props) {
  const copy = t.playback;
  const range = useRef<HTMLInputElement>(null);
  const toggle = useRef<HTMLButtonElement>(null);
  const selected = useRef<HTMLButtonElement>(null);
  const [selection, setSelection] = useState<{ run: string; frame?: string }>();
  const [expanded, setExpanded] = useState(false);
  const [playing, setPlaying] = useState(false);
  const pinned = selection && runs.findIndex((run) => run.id === selection.run);
  const runIndex = pinned != null && pinned >= 0 ? pinned : runs.length - 1;
  const run = runs[runIndex];
  const frames = useMemo(() => run ? runHistory(run, t) : [], [run, t]);
  const end = frames.length - 1;
  const found = frames.findIndex((frame) => identity(frame) === selection?.frame);
  const index = found >= 0 ? found : end;
  const frame = frames[index];
  const marks = useMemo(() => filmstrip(frames.length), [frames.length]);

  function select(next: number) {
    const entry = frames[Math.min(end, Math.max(0, next))];
    setSelection({ run: run.id, frame: identity(entry) });
  }
  function seek(next: number) {
    setPlaying(false);
    setExpanded(true);
    select(next);
  }
  function change(next: number) {
    setPlaying(false);
    setSelection({ run: runs[next].id });
  }
  function close() {
    setPlaying(false);
    setExpanded(false);
    toggle.current?.focus({ preventScroll: true });
  }
  function play() {
    if (!playing) {
      setExpanded(true);
      if (index === end) select(0);
    }
    setPlaying((v) => !v);
  }

  useEffect(() => {
    if (expanded) selected.current?.scrollIntoView({ block: "nearest" });
  }, [index, run?.id, expanded]);

  const next = frames[index + 1] && identity(frames[index + 1]);
  useEffect(() => {
    if (!playing) return;
    if (!next || !run) {
      setPlaying(false);
      return;
    }
    const advance = window.setTimeout(() => setSelection({ run: run.id, frame: next }), 2100);
    return () => clearTimeout(advance);
  }, [playing, next, run?.id]);

  if (!run || !frame) return null;
  const Glyph = icon(frame);
  const Status = frame.state === "error" ? CircleAlert : frame.state === "running" ? Clock3 : Check;
  const state = frame.state === "error" ? t.codeFailedBadge : frame.state === "running" ? copy.live : copy.complete;
  const playAction = playing ? copy.pause : copy.play;
  const oneStep = end === 0;
  const position = oneStep ? 0 : index / end * 100;
  const duration = elapsed(frame.duration, t);
  const Collapse = expanded ? ChevronDown : ChevronUp;
  const preview = frame.title + " · " + (frame.label?.slice(0, 240) || state);

  return (
    <section className="replay" aria-label={copy.title} data-expanded={expanded} data-playing={playing}
      onKeyDown={(e) => {
        if (e.altKey || e.ctrlKey || e.metaKey || e.nativeEvent.isComposing) return;
        if (e.key === "Escape" && expanded) {
          e.preventDefault();
          close();
        } else if (e.target !== range.current && (e.key === "ArrowLeft" || e.key === "ArrowRight")) {
          e.preventDefault();
          seek(index + (e.key === "ArrowLeft" ? -1 : 1));
          range.current?.focus({ preventScroll: true });
        }
      }}>
      {expanded && (
        <div className="replay-detail" id="run-history">
          <header>
            <span title={run.prompt}>{run.prompt}</span>
            {runs.length > 1 && (
              <div className="replay-switch">
                <button type="button" className="btn-ghost" aria-label={t.shell.previous} disabled={runIndex === 0}
                  onClick={() => change(runIndex - 1)}><ChevronLeft size={15} /></button>
                <output>{copy.run} {pad(runIndex)} / {pad(runs.length - 1)}</output>
                <button type="button" className="btn-ghost" aria-label={t.shell.next} disabled={runIndex === runs.length - 1}
                  onClick={() => change(runIndex + 1)}><ChevronRight size={15} /></button>
              </div>
            )}
            <button type="button" className="btn-ghost" aria-label={t.closeBtn} title={t.closeBtn} onClick={close}><X size={16} /></button>
          </header>
          <div className="replay-main">
            <nav className="scroller" aria-label={copy.title}>
              {frames.map((entry, i) => {
                const Symbol = icon(entry);
                return (
                  <button type="button" key={identity(entry)} ref={index === i ? selected : undefined}
                    data-kind={entry.kind} data-state={entry.state} aria-current={index === i ? "step" : undefined}
                    onClick={() => seek(i)} title={entry.title + " · " + (entry.label?.slice(0, 240) ?? "")}>
                    <Symbol size={15} aria-hidden />
                    <span><strong>{entry.title}</strong><small>{entry.label?.slice(0, 120) || "…"}</small></span>
                  </button>
                );
              })}
            </nav>
            <article data-kind={frame.kind} data-state={frame.state}>
              <div className="replay-heading">
                <Glyph size={16} />
                <h3>{frame.title}</h3>
                {duration && <time>{duration}</time>}
                <span title={state}><Status size={14} aria-label={state} /></span>
                <button type="button" className="btn-ghost replay-jump" title={copy.jump} aria-label={copy.jump}
                  onClick={() => { close(); onJump(run.id, frame); }}><ArrowUpRight size={16} /></button>
              </div>
              <div key={run.id + "-" + index} className="replay-content scroller" tabIndex={0}>
                <FrameBody t={t} run={run} frame={frame} />
              </div>
            </article>
          </div>
        </div>
      )}
      <div className="replay-controls">
        <button type="button" ref={toggle} className="btn-ghost replay-trigger" title={preview}
          aria-label={copy.title} aria-expanded={expanded} aria-controls={expanded ? "run-history" : undefined}
          onClick={() => expanded ? close() : setExpanded(true)}>
          <Clapperboard size={15} /><span>{copy.title}</span><Collapse size={13} />
        </button>
        <button type="button" className="btn-ghost replay-play" aria-label={playAction} title={playAction}
          onClick={play} disabled={oneStep}>{playing ? <Pause size={14} /> : <Play size={14} />}</button>
        <div className="replay-track">
          <div aria-hidden className="replay-marks">
            <b style={{ transform: `scaleX(${position / 100})` }} />
            {marks.map((at) => <span key={at} data-kind={frames[at].kind} data-state={frames[at].state}
              data-selected={at === index} data-past={at <= index} style={{ left: (oneStep ? 0 : at / end * 100) + "%" }} />)}
            <i style={{ transform: `translateX(${position}cqi)` }} />
          </div>
          <input ref={range} type="range" min={0} max={end} step={1} value={index} disabled={oneStep}
            aria-label={copy.title} aria-valuetext={t.map.point + " " + (index + 1) + " · " + frame.title}
            onClick={() => setExpanded(true)}
            onChange={(event) => seek(event.currentTarget.valueAsNumber)} />
        </div>
        <output title={preview}>{pad(index)} / {pad(end)}</output>
        <button type="button" className="btn-ghost" aria-label={copy.latest} title={copy.latest}
          disabled={!selection && !playing} onClick={() => { setSelection(undefined); setPlaying(false); }}>
          <FastForward size={14} />
        </button>
      </div>
    </section>
  );
}
