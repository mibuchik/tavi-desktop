import {
  Check,
  Copy,
  ChevronDown,
  Cpu,
  Download,
  FolderOpen,
  HardDrive,
  RefreshCw,
  ShieldCheck,
  Trash2,
  X,
} from "lucide-react";
import { useState } from "react";
import { ArenaMark } from "./ArenaMark";
import type { UiStrings } from "../lib/i18n";
import type {
  AppLanguage,
  HardwareFitBadge,
  HardwareSnapshot,
  ModelItemStatus,
  NetworkAuditSnapshot,
} from "../lib/types";

interface ModelsViewProps {
  t: UiStrings;
  lang: AppLanguage;
  hardware: HardwareSnapshot | null;
  audit: NetworkAuditSnapshot | null;
  modelsDir: string;
  models: ModelItemStatus[];
  onRefreshHardware: () => void;
  onRefreshModels: () => void;
  onPickModelsDir: () => void;
  onDownloadModel: (modelId: string) => void;
  onCancelDownload: (modelId: string) => void;
  onDeleteModel: (modelId: string) => void;
  onClearAudit: () => void;
}

function formatGb(bytes: number): string {
  return `${(bytes / 1e9).toFixed(2)} GB`;
}

function formatSpeed(bps: number): string {
  if (!bps || bps <= 0) return "";
  if (bps >= 1024 * 1024) return `${(bps / (1024 * 1024)).toFixed(1)} MB/s`;
  return `${Math.round(bps / 1024)} KB/s`;
}

function formatEta(sec?: number): string {
  if (!sec || sec <= 0 || !Number.isFinite(sec)) return "";
  if (sec < 60) return `${sec}s`;
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${m}m ${s}s`;
}

function fitBadgeClass(badge?: HardwareFitBadge): string {
  if (badge === "ideal") return "fit-badge ideal";
  if (badge === "hybrid" || badge === "cpu-moe") return "fit-badge warn";
  return "fit-badge err";
}

function MemoryRings({ gpu, ram }: { gpu?: number; ram?: number }) {
  return (
    <svg className="memory-rings" aria-hidden viewBox="0 0 108 108" fill="none" strokeWidth={8}>
      {[gpu, ram].map((pct, index) => (
        <g key={index} transform="rotate(-90 54 54)">
          <circle cx={54} cy={54} r={46 - index * 13} stroke="var(--border-subtle)" />
          {pct != null && pct > 0 && <circle cx={54} cy={54} r={46 - index * 13}
            stroke={index === 0 ? "var(--accent)" : "var(--ok)"} strokeLinecap="round"
            pathLength={100} strokeDasharray={pct + " 100"} />}
        </g>
      ))}
      <Cpu x={42} y={42} size={24} strokeWidth={1.5} color="var(--text-muted)" />
    </svg>
  );
}

export function ModelsView({
  t,
  lang,
  hardware,
  audit,
  modelsDir,
  models,
  onRefreshHardware,
  onRefreshModels,
  onPickModelsDir,
  onDownloadModel,
  onCancelDownload,
  onDeleteModel,
  onClearAudit,
}: ModelsViewProps) {
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [auditOpen, setAuditOpen] = useState(false);
  const [filter, setFilter] = useState<"all" | "installed" | "transfers">("all");
  const [expanded, setExpanded] = useState<string>();
  const [copyFailed, setCopyFailed] = useState(false);
  const labels = t.library;
  const groups = {
    all: models,
    installed: models.filter((m) => m.installed),
    transfers: models.filter((m) => m.partialBytes || (m.activeProgress &&
      m.activeProgress.status !== "cancelled" && m.activeProgress.status !== "done")),
  };

  const copyCmd = async (key: string, text: string) => {
    try {
      setCopyFailed(false);
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(null), 1400);
    } catch {
      setCopyFailed(true);
    }
  };

  const gpu = hardware?.gpus?.[0];
  const vramPct = gpu && gpu.totalMb > 0 ? Math.min(100, Math.round((gpu.usedMb / gpu.totalMb) * 100)) : 0;
  const ramPct =
    hardware && hardware.ramTotalGb > 0
      ? Math.min(100, Math.round((hardware.ramUsedGb / hardware.ramTotalGb) * 100))
      : 0;
  const isZeroCloud = !!audit && audit.cloudRequests === 0 && audit.cloudBytesOut === 0;

  return (
    <section className="view-pane library" aria-label={t.modelsTitle}>
      <header className="view-header">
        <div>
          <h1>{t.modelsTitle}</h1>
          <p>{t.modelsSubtitle}</p>
        </div>
        <div style={{ display: "flex", gap: 8 }}>
          <button
            type="button"
            className="btn-secondary"
            onClick={() => {
              onRefreshHardware();
              onRefreshModels();
            }}
          >
            <RefreshCw size={14} />
            {t.refresh}
          </button>
        </div>
      </header>

      <div className="models-body scroller">
        <div className="telemetry-grid">
          <div className="telemetry-card memory">
            <div className="telemetry-card-head">
              <span className="telemetry-card-title" title={gpu?.name}>{gpu?.name || t.gpuUnavailable}</span>
              {gpu && (gpu.tempC != null || gpu.utilPct != null) && (
                <span className="memory-temp">{[gpu.tempC != null && gpu.tempC + "°C", gpu.utilPct != null && gpu.utilPct + "%"].filter(Boolean).join(" · ")}</span>
              )}
            </div>
            <div className="memory-body">
              <MemoryRings gpu={gpu && gpu.totalMb > 0 ? vramPct : undefined} ram={hardware ? ramPct : undefined} />
              <dl>
                <div><dt>VRAM</dt><dd>{gpu && gpu.totalMb > 0 ?
                  <><strong>{(gpu.usedMb / 1024).toFixed(1)}</strong> / {(gpu.totalMb / 1024).toFixed(1)} GB</> : "—"}</dd></div>
                <div><dt>RAM</dt><dd>{hardware && hardware.ramTotalGb > 0 ?
                  <><strong>{hardware.ramUsedGb.toFixed(1)}</strong> / {hardware.ramTotalGb.toFixed(1)} GB</> : "—"}</dd></div>
              </dl>
            </div>
          </div>
          <div className="telemetry-card network">
            <div className="telemetry-card-head">
              <span className="telemetry-card-title">{t.networkAuditTitle}</span>
              <button type="button" className="btn-ghost" aria-expanded={auditOpen} onClick={() => setAuditOpen((v) => !v)}>
                {auditOpen ? t.hideLog : t.inspectLog}<ChevronDown size={14} />
              </button>
            </div>
            <dl className="network-totals">
              <div><dt>{t.localRequestsLabel}</dt><dd>{audit?.localRequests ?? "—"}</dd></div>
              <div title="Hugging Face, GitHub"><dt>{t.registryRequestsLabel}</dt><dd>{audit?.registryRequests ?? "—"}</dd></div>
              <div><dt>{t.cloudRequestsLabel}</dt><dd>{audit?.cloudRequests ?? "—"}</dd></div>
            </dl>
            <div className="network-status" data-state={!audit ? "unknown" : isZeroCloud ? "ok" : "active"}>
              <ShieldCheck size={14}/>{!audit ? labels.noData : isZeroCloud ? t.zeroCloudBadge : t.cloudRequestsCount(audit.cloudRequests)}
              {auditOpen && !!audit?.recent.length && <button type="button" className="btn-ghost" onClick={onClearAudit}>{t.clearLog}</button>}
            </div>
            {auditOpen ? (
              <div className="audit-log-list scroller">
                {!audit || audit.recent.length === 0 ? (
                  <div style={{ fontSize: 12, color: "var(--text-muted)" }}>{t.noNetworkEvents}</div>
                ) : (
                  audit.recent.slice(0, 20).map((ev) => (
                    <div key={ev.id} className="audit-log-row">
                      <span className={`audit-scope ${ev.scope}`}>{ev.scope}</span>
                      <span className="audit-host">{ev.host}{ev.path}</span>
                      <span style={{ color: "var(--text-muted)" }}>{ev.status ?? "—"}</span>
                    </div>
                  ))
                )}
              </div>
            ) : null}
          </div>
        </div>

        {/* Storage folder strip */}
        <div className="models-dir-bar">
          <div style={{ display: "flex", alignItems: "center", gap: 8, minWidth: 0 }}>
            <HardDrive size={14} color="var(--accent)" />
            <span style={{ fontSize: 12, color: "var(--text-muted)", flexShrink: 0 }}>{t.modelsFolderLabel}:</span>
            <code className="models-dir-path" title={modelsDir}>{modelsDir || "—"}</code>
          </div>
          <button type="button" className="btn-secondary" onClick={onPickModelsDir}>
            <FolderOpen size={14} />
            {t.changeFolder}
          </button>
        </div>

        <div className="library-filters" role="group" aria-label={t.modelsTitle}>
          {(["all", "installed", "transfers"] as const).map((key) => (
            <button key={key} type="button" aria-pressed={filter === key} onClick={() => setFilter(key)}>
              {labels[key]} <span>{groups[key].length}</span>
            </button>
          ))}
          {hardware?.recommendations && <span className="library-fit-key">{labels.estimates}</span>}
        </div>
        {copyFailed && <div role="alert" className="code-alert">{labels.copyFailed}</div>}
        <div className="models-grid">
          {!groups[filter].length && <div className="library-empty">
            <HardDrive size={24} />{models.length ? labels.empty : t.verifyingSha256}
            {filter !== "all" && <button type="button" className="btn-secondary" onClick={() => setFilter("all")}>{labels.all}</button>}
          </div>}
          {groups[filter].map((m) => {
            const fit = hardware?.recommendations?.[m.id];
            const fitNote = fit ? (lang === "ru" ? fit.noteRu : fit.noteEn) : "";
            const prog = m.activeProgress;
            const isDownloading = prog?.status === "downloading";
            const isVerifying = prog?.status === "verifying";
            const pct =
              prog && prog.totalBytes > 0
                ? Math.min(100, Math.round((prog.downloadedBytes / prog.totalBytes) * 100))
                : m.partialBytes > 0
                  ? Math.min(99, Math.round((m.partialBytes / m.sizeBytes) * 100))
                  : 0;

            const open = expanded === m.id;
            const title = labels.details + " · " + m.name;
            const identity = m.id.startsWith("xallbi-") ? "a" : "b";
            return (
              <article key={m.id} className="model-card" data-id={m.id}>
                <div className="model-line">
                  <button type="button" className="model-expand" aria-label={title}
                    aria-expanded={open} title={title} onClick={() => setExpanded(open ? undefined : m.id)}>
                    <ArenaMark name={m.id} side={identity} />
                    <span className="model-info"><strong>{m.name}</strong><small>{m.family}</small></span>
                    <span className="model-info model-meta"><strong>{formatGb(m.sizeBytes)}</strong><small>{m.contextLabel}</small></span>
                    {fit && <span className={fitBadgeClass(fit.badge)} title={labels.estimates + " · " + fitNote}>{fitNote}</span>}
                    <ChevronDown size={15} />
                  </button>
                  <div className="model-operation">
                    {isDownloading || isVerifying ? (
                      <button type="button" className="btn-secondary" onClick={() => onCancelDownload(m.id)}>
                        <X size={14} />{t.cancelDownload}
                      </button>
                    ) : m.installed ? (
                      <button type="button" className="btn-ghost on-device" aria-expanded={open}
                        onClick={() => setExpanded(open ? undefined : m.id)} title={title}>
                        <Check size={14} />{m.previousRelease ? labels.updateAvailable : t.modelInstalled}
                      </button>
                    ) : (
                      <button type="button" className="btn-secondary" onClick={() => onDownloadModel(m.id)}>
                        <Download size={14} />{m.partialBytes > 0 ? t.resumeDownload : t.downloadModel}
                      </button>
                    )}
                  </div>
                </div>
                {isDownloading || isVerifying || prog?.status === "error" || (m.partialBytes > 0 && (!m.installed || m.previousRelease)) ? (
                  <div className="model-progress-box">
                    <div role="progressbar" aria-label={m.name} aria-valuenow={isVerifying ? undefined : pct} className="telemetry-bar-track">
                      <div
                        className="telemetry-bar-fill"
                        style={{ width: `${isVerifying ? 100 : pct}%` }}
                      />
                    </div>
                    <div className="telemetry-sub">
                      <span>
                        {isVerifying
                          ? t.verifyingSha256
                          : prog?.status === "error"
                            ? prog.error || t.downloadError
                            : `${pct}% · ${formatGb(prog?.downloadedBytes ?? m.partialBytes)} / ${formatGb(m.sizeBytes)}`}
                      </span>
                      <span>
                        {isDownloading
                          ? `${formatSpeed(prog?.speedBps || 0)} ${formatEta(prog?.etaSec)}`
                          : ""}
                      </span>
                    </div>
                  </div>
                ) : null}

                {open && (
                  <div className="model-info-panel">
                    <dl>
                      <div><dt>GGUF</dt><dd>{m.quantLabel} · {m.contextLabel}</dd></div>
                      <div><dt>{labels.requirements}</dt><dd>VRAM ≥ {m.minVramGb} GB · RAM ≥ {m.minRamGb} GB</dd></div>
                      <div><dt>{labels.estimates}</dt><dd>{fitNote || m.speedLabel}</dd></div>
                      <div><dt>Hugging Face</dt><dd>{m.hfRepo}</dd></div>
                      <div><dt>SHA-256 · HF</dt><dd><code>{m.sha256}</code></dd></div>
                      {m.previousRelease && m.localSha256 && (
                        <div><dt>{labels.previousLabel} · SHA-256</dt><dd><code>{m.localSha256}</code></dd></div>
                      )}
                    </dl>
                    {m.previousRelease && (
                      <div className="model-update">
                        <span>{labels.previousRelease}</span>
                        {!isDownloading && !isVerifying && (
                          <button type="button" className="btn-secondary" onClick={() => onDownloadModel(m.id)}>
                            <Download size={14} />{m.partialBytes ? t.resumeDownload : labels.installUpdate}
                          </button>
                        )}
                      </div>
                    )}
                    <div className="model-card-actions">
                      <span>{labels.command}</span>
                      {([["llama-server", m.llamaCmd], ...(m.ollamaCmd ? [["Ollama", m.ollamaCmd]] : [])]).map(([name, cmd]) => (
                        <button type="button" className="btn-ghost" key={name} title={cmd}
                          aria-label={labels.command + " · " + name} onClick={() => void copyCmd(m.id + name, cmd)}>
                          {copiedKey === m.id + name ? <Check size={13} color="var(--ok)" /> : <Copy size={13} />}{name}
                        </button>
                      ))}
                      {m.installed && !isDownloading && !isVerifying && <button type="button" className="btn-ghost remove-model" onClick={() => onDeleteModel(m.id)}>
                        <Trash2 size={13} />{t.deleteModel}
                      </button>}
                    </div>
                  </div>
                )}
              </article>
            );
          })}
        </div>
      </div>
    </section>
  );
}
