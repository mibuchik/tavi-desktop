import {
  ArrowLeftRight, ArrowRight, BrainCircuit, Check, Eye, EyeOff, FolderKanban, RotateCcw, Send, Square, Zap,
} from "lucide-react";
import { busy, emptySlot, RoundEvents, updateSlot, type SlotState } from "../lib/arena";
import { ArenaMark } from "./ArenaMark";
import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { formatChatMessageModelLabel, makeExternalChatModelValue } from "../lib/externalProviders";
import type { UiStrings } from "../lib/i18n";
import { renderMarkdownToRawHtml, safeSetHTML } from "../lib/sanitize";
import type {
  CompareStreamEvent,
  EffortLevel,
  ExternalApiProvider,
  MessageMetrics,
  Project,
} from "../lib/types";
import { EFFORT_KEYS, MODEL_OPTIONS } from "./Composer";
import { SelectMenu } from "./SelectMenu";

function SafeProse({ markdown }: { markdown: string }) {
  const ref = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    void safeSetHTML(el, renderMarkdownToRawHtml(markdown));
  }, [markdown]);
  return <div ref={ref} className="prose" />;
}

interface Round {
  prompt: string;
  a: string;
  b: string;
  effort: EffortLevel;
  megaThink: boolean;
  projectId: string | null;
}

interface CompareViewProps {
  t: UiStrings;
  projects: Project[];
  externalProviders: ExternalApiProvider[];
  defaultEffort: EffortLevel;
  onStartCompare: (params: {
    prompt: string;
    modelA: string;
    modelB: string;
    effort: EffortLevel;
    megaThink: boolean;
    projectId?: string | null;
  }) => Promise<{ compareId: string; mode: "parallel" | "sequential" }>;
  onStopCompare: (compareId: string) => Promise<void>;
  onSubscribeCompare: (cb: (ev: CompareStreamEvent) => void) => () => void;
  onPromoteWinner: (params: {
    prompt: string;
    answer: string;
    thinking?: string;
    model: string;
    effort: EffortLevel;
    metrics?: MessageMetrics;
    projectId?: string | null;
  }) => Promise<void>;
}

function formatMetricsBadge(m?: MessageMetrics): string {
  if (!m) return "";
  const parts: string[] = [];
  if (m.tokensPerSec) parts.push(`${m.tokensPerSec} t/s`);
  if (m.ttftMs) parts.push(`TTFT ${m.ttftMs < 1000 ? `${m.ttftMs} ms` : `${(m.ttftMs / 1000).toFixed(2)}s`}`);
  if (m.outputTokens) parts.push(`${m.outputTokens} tok`);
  if (m.isLocal !== undefined) parts.push(m.isLocal ? "Local" : "Cloud");
  return parts.join(" · ");
}

export function CompareView({
  t,
  projects,
  externalProviders,
  defaultEffort,
  onStartCompare,
  onStopCompare,
  onSubscribeCompare,
  onPromoteWinner,
}: CompareViewProps) {
  const [modelA, setModelA] = useState("xallbi-nam");
  const [modelB, setModelB] = useState("xallbi-ion");
  const [effort, setEffort] = useState<EffortLevel>(defaultEffort);
  const [megaThink, setMegaThink] = useState(false);
  const [projectId, setProjectId] = useState<string>("");
  const [prompt, setPrompt] = useState("");
  const [blind, setBlind] = useState(false);
  const [revealed, setRevealed] = useState(false);
  const [pick, setPick] = useState<"a" | "b">();
  const [round, setRound] = useState<Round>();
  const [fault, setFault] = useState("");
  const input = useRef<HTMLTextAreaElement>(null);
  const [compareId, setCompareId] = useState<string | null>(null);
  const [execMode, setExecMode] = useState<"parallel" | "sequential" | null>(null);
  const [slotA, setSlotA] = useState(emptySlot);
  const [slotB, setSlotB] = useState(emptySlot);
  const [events] = useState(() => new RoundEvents((event) => {
    const set = event.slot === "a" ? setSlotA : setSlotB;
    set((prev) => updateSlot(prev, event));
  }));

  const modelOptions = useMemo(() => {
    const builtIn = MODEL_OPTIONS.map(({ value, label }) => ({
      value, label, description: t.modelDescriptions[value],
    }));
    const ext = externalProviders
      .filter((p) => p.enabled)
      .flatMap((p) =>
        p.models.map((mid) => ({
          value: makeExternalChatModelValue(p.id, mid),
          label: `${mid} (${p.name})`,
          description: `${p.name} · ${p.protocol}`,
        })),
      );
    return [...builtIn, ...ext];
  }, [t.modelDescriptions, externalProviders]);
  const effortOptions = useMemo(
    () => EFFORT_KEYS.map((k) => ({ value: k, label: t.effortLabels[k], description: t.effortDescriptions[k] })),
    [t.effortLabels, t.effortDescriptions],
  );
  const projectOptions = useMemo(
    () => [{ value: "", label: t.noProject }, ...projects.map((p) => ({ value: p.id, label: p.name }))],
    [projects, t.noProject],
  );

  useEffect(() => onSubscribeCompare((event) => events.receive(event)), [onSubscribeCompare, events]);

  const isRunning = busy(slotA) || busy(slotB);
  const masked = !!round && blind && !revealed;
  const bothReady = !isRunning && !!slotA.content && !!slotB.content &&
    slotA.status === "done" && slotB.status === "done";
  const copy = t.arena;
  const failure = (error: unknown) => setFault(error instanceof Error ? error.message : copy.failed);

  function reset() {
    events.stop();
    setRound(undefined);
    setRevealed(false);
    setPick(undefined);
    setFault("");
    setSlotA(emptySlot);
    setSlotB(emptySlot);
    setCompareId(null);
    setExecMode(null);
    input.current?.focus();
  }

  async function handleRun() {
    const trimmed = prompt.trim();
    if (!trimmed || isRunning || masked) return;
    const shuffle = blind && Math.random() < .5;
    const next = {
      prompt: trimmed, a: shuffle ? modelB : modelA, b: shuffle ? modelA : modelB,
      effort, megaThink, projectId: projectId || null,
    };
    setRound(next);
    setPick(undefined);
    setRevealed(false);
    setFault("");
    setCompareId(null);
    setExecMode(null);
    setSlotA({ ...emptySlot, status: "streaming" });
    setSlotB({ ...emptySlot, status: "streaming" });
    events.start();
    try {
      const result = await onStartCompare({
        prompt: trimmed, modelA: next.a, modelB: next.b, effort, megaThink, projectId: next.projectId,
      });
      setCompareId(result.compareId);
      setExecMode(result.mode);
      events.bind(result.compareId);
    } catch (error) {
      reset();
      failure(error);
    }
  }

  async function handleStop() {
    if (!compareId) return;
    try {
      await onStopCompare(compareId);
      events.stop();
      const stop = (s: SlotState): SlotState => busy(s) ? { ...s, status: "stopped" } : s;
      setSlotA(stop);
      setSlotB(stop);
      setRevealed(true);
    } catch (error) {
      failure(error);
    }
  }

  const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      void handleRun();
    }
  };

  const renderColumn = (slot: SlotState, side: "a" | "b") => {
    const letter = side.toUpperCase();
    const selectedModel = round?.[side] ?? (side === "a" ? modelA : modelB);
    const id = slot.routedModel || selectedModel;
    const modelTitle = modelOptions.find((m) => m.value === id)?.label ?? formatChatMessageModelLabel(id, externalProviders);
    const metricsText = formatMetricsBadge(slot.metrics);
    const title = masked ? copy.hidden + " " + letter : modelTitle;
    const vote = () => { setPick(side); setRevealed(true); };
    return (
      <section className="compare-col" data-side={side} data-picked={pick === side} aria-label={title}>
        <div className="compare-col-head">
          <span className="arena-letter">{letter}</span>
          {round ? (
            <strong title={title}>{title}</strong>
          ) : (
            <SelectMenu value={selectedModel} options={modelOptions} onChange={side === "a" ? setModelA : setModelB}
              ariaLabel={t.modelLabel + " " + letter} align={side === "a" ? "start" : "end"} />
          )}
          {pick === side && <span className="arena-winner"><Check size={14}/>{copy.chosen}</span>}
          {slot.status === "queued" && <span className="chip warn">{t.compareQueued}</span>}
          {slot.status === "streaming" && <span className="shimmer-text">{t.generating}</span>}
          {slot.status === "stopped" && <span className="chip">{copy.paused}</span>}
        </div>
        <div className="compare-col-body scroller" tabIndex={0}>
          {slot.thinking && !masked && (
            <details className="compare-think" open={slot.status === "streaming" && !slot.content}>
              <summary><BrainCircuit size={13} />{t.reasoningTrace}</summary>
              <pre className="scroller">{slot.thinking}</pre>
            </details>
          )}
          {slot.status === "error" && <div className="arena-error" role="alert">{masked ? copy.failed : slot.error || copy.failed}</div>}
          {slot.content ? <SafeProse markdown={slot.content} /> :
            slot.status !== "error" && !slot.thinking && (
              <div className="arena-wait" data-live={busy(slot)}>
                <ArenaMark name={masked ? letter : id} side={side} />
                <span>{slot.status === "idle" ? title : slot.status === "queued" ? t.compareQueuedHint :
                  slot.status === "streaming" ? t.generating : slot.status === "stopped" ? copy.paused : t.playback.empty}</span>
              </div>
            )}
        </div>
        {round && slot.status === "done" && slot.content && (
          <div className="compare-col-foot">
            {masked ? (
              <button type="button" className="btn-secondary" disabled={!bothReady} onClick={vote}>
                <Check size={14} />{copy.pick} {letter}
              </button>
            ) : (
              <>
                {metricsText && <span className="arena-metrics">{metricsText}</span>}
                <button type="button" className="btn-secondary" onClick={() => {
                  void onPromoteWinner({
                    prompt: round.prompt, answer: slot.content, thinking: slot.thinking || undefined,
                    model: selectedModel, effort: round.effort, metrics: slot.metrics, projectId: round.projectId,
                  }).catch(failure);
                }}>
                  {t.continueWithWinner}<ArrowRight size={13} />
                </button>
              </>
            )}
          </div>
        )}
      </section>
    );
  };

  return (
    <section className="view-pane arena" aria-label={t.compareTitle}>
      <header className="view-header">
        <div>
          <h1>{t.compareTitle}</h1>
          <p>{masked ? copy.revealHint : blind && !round ? copy.blindHint : t.compareSubtitle}</p>
        </div>
        {execMode && <span className="chip arena-mode"><Zap size={13} />{execMode === "sequential" ? t.compareModeSequential : t.compareModeParallel}</span>}
        {!round ? (
          <button type="button" className="btn-secondary arena-blind" aria-pressed={blind}
            title={copy.blindHint} onClick={() => setBlind(!blind)}><EyeOff size={15} />{copy.blind}</button>
        ) : masked ? (
          <button type="button" className="btn-secondary arena-reveal" onClick={() => setRevealed(true)}><Eye size={15}/>{copy.reveal}</button>
        ) : (
          <button type="button" className="btn-secondary arena-reset" disabled={isRunning} onClick={reset}>
            <RotateCcw size={14}/>{copy.reset}
          </button>
        )}
      </header>
      {fault && <div className="code-alert" role="alert">{fault}</div>}
      <div className="compare-grid" key={compareId ?? "ready"}>
        {renderColumn(slotA, "a")}
        {!round && (
          <button type="button" className="arena-swap" aria-label={copy.swap} title={copy.swap}
            onClick={() => { setModelB(modelA); setModelA(modelB); }}><ArrowLeftRight size={16} /></button>
        )}
        {renderColumn(slotB, "b")}
      </div>
      <div className="compare-composer">
        <div className="composer-box">
          <textarea className="composer-textarea scroller" ref={input} rows={2} value={prompt}
            onChange={(e) => setPrompt(e.target.value)} onKeyDown={onKeyDown}
            aria-label={t.comparePlaceholder} placeholder={t.comparePlaceholder} readOnly={isRunning || masked} />
          <div className="composer-bar">
            <div className="composer-controls" inert={isRunning || masked}>
              <SelectMenu value={effort} options={effortOptions} onChange={setEffort}
                ariaLabel={t.effortLabel} prefix={t.effortPrefix} placement="up" />
              <button type="button" className="toggle-pill" aria-pressed={megaThink} title={t.megaThinkTitle}
                onClick={() => setMegaThink((v) => !v)}><BrainCircuit size={15} />MegaThink</button>
              {projects.length > 0 && <>
                <FolderKanban size={15} aria-hidden />
                <SelectMenu value={projectId} options={projectOptions} onChange={setProjectId}
                  ariaLabel={t.projectLabel} prefix={t.projectPrefix} placement="up" />
              </>}
            </div>
            {isRunning ? (
              <button type="button" className="btn-secondary" disabled={!compareId} onClick={() => void handleStop()}>
                <Square size={14} />{t.stopGeneration}
              </button>
            ) : masked ? (
              <button type="button" className="btn-secondary arena-reset" onClick={reset}>
                <RotateCcw size={14}/>{copy.reset}
              </button>
            ) : (
              <button type="button" className="btn-primary" onClick={() => void handleRun()} disabled={!prompt.trim()}>
                <Send size={14} />{t.runCompare}
              </button>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
