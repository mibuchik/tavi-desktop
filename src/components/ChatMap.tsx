import { ArrowUpRight, Crosshair, GitBranch, Map as MapIcon, Minus, Plus, X } from "lucide-react";
import { useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent } from "react";
import { extractArtifactsFromMessage } from "../lib/artifacts";
import { adjacentStop, chatMap, type ChatLane, type ChatStop } from "../lib/chatMap";
import { formatChatMessageModelLabel } from "../lib/externalProviders";
import type { UiStrings } from "../lib/i18n";
import type { ChatThread, ExternalApiProvider } from "../lib/types";
import { displayName } from "../lib/workspace";
import { AssistantIdentity } from "./BrandMarks";

interface Props {
  t: UiStrings;
  threads: ChatThread[];
  current: ChatThread;
  providers: ExternalApiProvider[];
  streamingThreadId?: string;
  onClose: () => void;
  onOpen: (threadId: string, messageId: string) => void;
  onFork: (messageId: string, threadId: string) => void;
}

const palette = ["var(--accent)", "var(--ok)", "var(--iris)", "var(--warn)", "var(--rose)"];
const column = 192;
const height = 92;
const x = (lane: number) => 40 + lane * column;
const y = (row: number) => 60 + row * height;
const tint = (lane: number) => ({ "--line": palette[lane % palette.length], "--lane": Math.min(5, lane) } as CSSProperties);
const ordinal = (n: number) => String(n + 1).padStart(2, "0");

function Track({ lane, offset }: { lane: ChatLane; offset: number }) {
  const { from, stops } = lane;
  const first = stops[0];
  const left = x(first.lane);
  const top = y(first.row);
  const split = top - height / 2 + offset;
  const fork = from && [
    "M", x(from.lane), y(from.row),
    "C", x(from.lane), split, x(from.lane) + 32, split, x(from.lane) + 58, split,
    "H", left - 52,
    "Q", left, split, left, top,
  ].join(" ");
  return (
    <g style={tint(first.lane)} fill="none" stroke="var(--line)" strokeWidth="3.5" strokeLinecap="round">
      {from && <path d={fork} strokeDasharray={first.forkOnly ? "4 7" : undefined} />}
      <path d={`M ${left} ${top} V ${y(stops.at(-1)!.row)}`} />
    </g>
  );
}

function label(stop: ChatStop, t: UiStrings) {
  if (stop.forkOnly) return t.map.fresh;
  return stop.question?.content.trim().slice(0, 220) || stop.question?.attachments?.[0]?.name ||
    stop.answer?.content.slice(0, 120).replace(/<(?:tavi|xall)-artifact.+/i, "").trim() || t.map.response;
}

function Answer({ answer }: { answer: NonNullable<ChatStop["answer"]> }) {
  const { cleanMarkdown, artifacts } = extractArtifactsFromMessage(answer.id, answer.content, new Map());
  // Plain text keeps previews inert. Artifacts are named here and opened only from the thread.
  return (
    <>
      <p>{cleanMarkdown.replace(/\*\*([^*]+)\*\*/g, "$1").replace(/`([^`\n]+)`/g, "$1") || (!artifacts.length && "…")}</p>
      {artifacts.map((item) => <small key={item.id}>{item.title}</small>)}
    </>
  );
}

function keyOf(stop: ChatStop) {
  return (stop.question ?? stop.answer)!.id;
}

export function ChatMap({ t, threads, current, onClose, onOpen, onFork, providers, streamingThreadId }: Props) {
  const lanes = useMemo(() => chatMap(threads, current), [threads, current]);
  const here = lanes.find((lane) => lane.thread.id === current.id)?.stops.at(-1);
  const [point, setPoint] = useState<{ thread: string; id: string }>();
  const [scale, setScale] = useState(5);
  const zoom = scale / 5;
  const previousScale = useRef(scale);
  const viewport = useRef<HTMLDivElement>(null);
  function adjust(amount: number) {
    setScale((value) => Math.min(8, Math.max(3, value + amount)));
  }
  function select(item: ChatStop) {
    setPoint({ thread: lanes[item.lane].thread.id, id: keyOf(item) });
  }
  const dialog = useRef<HTMLDialogElement>(null);
  const selected = useRef<HTMLButtonElement>(null);
  const focusSelection = useRef(false);
  const drag = useRef<{ x: number; y: number } | null>(null);
  const stop = (point && lanes.find((lane) => lane.thread.id === point.thread)?.stops.find((item) => keyOf(item) === point.id)) || here;
  const selectedThread = stop && lanes[stop.lane].thread.id;
  const selectedId = stop && keyOf(stop);
  // Siblings forked at the same response share the junction but have separate rails.
  const offsets = useMemo(() => {
    const forks = new Map<number, ChatLane[]>();
    for (const lane of lanes) {
      if (!lane.from) continue;
      const group = forks.get(lane.from.row) ?? [];
      group.push(lane);
      forks.set(lane.from.row, group);
    }
    const values = new Map<ChatLane, number>();
    for (const group of forks.values()) {
      const step = Math.min(7, 30 / Math.max(1, group.length - 1));
      group.forEach((lane, i) => values.set(lane, ((group.length - 1) / 2 - i) * step));
    }
    return values;
  }, [lanes]);

  useLayoutEffect(() => {
    const el = dialog.current;
    if (!el) return;
    el.showModal();
    selected.current?.focus({ preventScroll: true });
    const map = viewport.current;
    const wheel = (event: WheelEvent) => {
      if ((!event.ctrlKey && !event.metaKey) || !event.deltaY) return;
      event.preventDefault();
      adjust(event.deltaY < 0 ? 1 : -1);
    };
    map?.addEventListener("wheel", wheel, { passive: false });
    return () => { map?.removeEventListener("wheel", wheel); el.close(); };
  }, []);
  useLayoutEffect(() => {
    const align = previousScale.current === scale ? "nearest" : "center";
    previousScale.current = scale;
    // Move roving focus in the same commit. Enter can arrive before the next frame.
    if (focusSelection.current) {
      focusSelection.current = false;
      selected.current?.focus({ preventScroll: true });
    }
    selected.current?.scrollIntoView({ block: align, inline: align });
  }, [selectedThread, selectedId, scale]);

  if (!stop || !here) return null;
  const { thread } = lanes[stop.lane];
  const { question, answer } = stop;
  const last = lanes.reduce((max, lane) => Math.max(max, lane.stops.at(-1)!.row), 0);
  const width = column * lanes.length + 32;
  const depth = y(last) + 60;
  const open = () => onOpen(thread.id, (question ?? answer)!.id);
  function move(event: KeyboardEvent, item: ChatStop) {
    if (event.key === "Enter") {
      event.preventDefault();
      onOpen(lanes[item.lane].thread.id, keyOf(item));
      return;
    }
    const next = adjacentStop(lanes, item, event.key);
    if (!next) return;
    event.preventDefault();
    if (next === item) return;
    focusSelection.current = true;
    select(next);
  }
  return (
    <dialog ref={dialog} className="chat-map" aria-labelledby="map-name" onCancel={onClose}
      onClick={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <header>
        <MapIcon size={19} aria-hidden />
        <h2 id="map-name">{t.map.title}</h2>
        <span>{t.map.branch} · {lanes.length}</span>
        <button type="button" className="btn-ghost" title={t.closeBtn} aria-label={t.closeBtn} onClick={onClose}><X size={18} /></button>
      </header>
      <div className="map-body">
        <div className="map-desk">
          <div className="map-window scroller" ref={viewport}
            onPointerDown={(event) => {
              if (event.pointerType === "touch" || event.button !== 0 || (event.target as Element).closest("button")) return;
              const el = event.currentTarget;
              if (event.clientX >= el.getBoundingClientRect().left + el.clientWidth ||
                  event.clientY >= el.getBoundingClientRect().top + el.clientHeight) return;
              drag.current = { x: event.clientX + el.scrollLeft, y: event.clientY + el.scrollTop };
              el.setPointerCapture(event.pointerId);
            }}
            onPointerMove={(event) => {
              if (drag.current) event.currentTarget.scrollTo(drag.current.x - event.clientX, drag.current.y - event.clientY);
            }}
            onLostPointerCapture={() => { drag.current = null; }}>
            <div className="map-canvas" style={{ width, height: depth, zoom }}>
              <svg width={width} height={depth} aria-hidden>
                {lanes.map((item) => <Track key={item.thread.id} lane={item} offset={offsets.get(item) ?? 0} />)}
              </svg>
              {lanes.map((lane, index) => lane.stops.map((item) => (
                <button
                  type="button"
                  className="map-stop"
                  key={lane.thread.id + "-" + item.row}
                  style={{ ...tint(index), left: x(index), top: y(item.row) }}
                  title={label(item, t)}
                  aria-pressed={item === stop}
                  aria-current={item === here ? "step" : undefined}
                  tabIndex={item === stop ? 0 : -1}
                  ref={item === stop ? selected : undefined}
                  onKeyDown={(event) => move(event, item)}
                  onClick={() => select(item)}
                  onDoubleClick={() => onOpen(lane.thread.id, (item.question ?? item.answer)!.id)}
                >
                  <i aria-hidden />
                  <span>{label(item, t)}</span>
                </button>
              )))}
            </div>
          </div>
          <div className="map-controls">
            <button type="button" title={t.map.zoomOut} aria-label={t.map.zoomOut} disabled={scale === 3}
              onClick={() => adjust(-1)}><Minus size={15} /></button>
            <output>{Math.round(zoom * 100)}%</output>
            <button type="button" title={t.map.zoomIn} aria-label={t.map.zoomIn} disabled={scale === 8}
              onClick={() => adjust(1)}><Plus size={15} /></button>
            <button type="button" title={t.map.center} aria-label={t.map.center} onClick={() => {
              setPoint(undefined);
              requestAnimationFrame(() => selected.current?.scrollIntoView({ block: "center", inline: "center" }));
            }}><Crosshair size={15} /></button>
            <span>{lanes.length === 1 ? t.map.tip : t.shell.navigate + "  ↑ ↓ ← →"}</span>
          </div>
        </div>
        <aside style={tint(stop.lane)}>
          <div className="map-details scroller" aria-live="polite" key={thread.id + stop.row}>
            <div className="map-index">
              <GitBranch size={15} aria-hidden />
              {ordinal(stop.lane)} <span> / </span> {t.map.point} {ordinal(stop.row)}
            </div>
            <h3>{displayName(thread.title, t)}</h3>
            {thread.id === current.id && <small>{t.map.current}</small>}
            {question && <>
              <h4>{t.map.question}</h4>
              <p>{question.content || question.attachments?.map((a) => a.name).join(", ")}</p>
            </>}
            {answer && <>
              <h4>
                <AssistantIdentity model={answer.model || thread.model}
                  label={formatChatMessageModelLabel(answer.model || thread.model, providers)} />
              </h4>
              <Answer answer={answer} />
            </>}
          </div>
          <footer>
            {answer?.content && !(streamingThreadId === thread.id && stop === lanes[stop.lane].stops.at(-1)) && (
              <button type="button" className="btn-secondary" title={t.forkFromHereHint}
                onClick={() => onFork(answer.id, thread.id)}><GitBranch size={15} />{t.forkFromHere}</button>
            )}
            <button type="button" className="btn-primary" onClick={open}>{t.map.jump}<ArrowUpRight size={16} /></button>
          </footer>
        </aside>
      </div>
    </dialog>
  );
}
