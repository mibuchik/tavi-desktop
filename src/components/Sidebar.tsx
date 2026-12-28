import { useEffect, useRef, useState, type CSSProperties } from "react";
import {
  Cpu, MessageSquare, Plus, RefreshCw, Search, Settings, ShieldCheck,
  SquareTerminal, Trash2, X,
} from "lucide-react";
import { destinations, displayName, folderName } from "../lib/workspace";
import { formatShortModelBadge } from "../lib/externalProviders";
import type { UiStrings } from "../lib/i18n";
import type {
  ApiHealth,
  ChatThread,
  CodeSession,
  ExternalApiProvider,
  HardwareSnapshot,
  NavTab,
  NetworkAuditSnapshot,
  Project,
} from "../lib/types";

interface SidebarProps {
  t: UiStrings;
  activeTab: NavTab;
  onSelectTab: (tab: NavTab) => void;
  threads: ChatThread[];
  activeThreadId: string | null;
  codeSessions: CodeSession[];
  activeCodeSessionId: string | null;
  projects: Project[];
  externalProviders?: ExternalApiProvider[];
  searchQuery: string;
  onSearchChange: (q: string) => void;
  canCreateNewChat: boolean;
  canCreateNewCodeChat: boolean;
  onNewChat: () => void;
  onNewCodeChat: () => void;
  onSelectThread: (id: string) => void;
  onDeleteThread: (id: string) => void;
  onSelectCodeSession: (id: string) => void;
  onDeleteCodeSession: (id: string) => void;
  health: ApiHealth | null;
  hardware: HardwareSnapshot | null;
  audit: NetworkAuditSnapshot | null;
  onRefreshHealth: () => void;
  onOpenSettings: () => void;
  mcpCount: number;
}

export function Sidebar({
  t,
  activeTab,
  onSelectTab,
  threads,
  activeThreadId,
  codeSessions,
  activeCodeSessionId,
  projects,
  externalProviders = [],
  searchQuery,
  onSearchChange,
  canCreateNewChat,
  canCreateNewCodeChat,
  onNewChat,
  onNewCodeChat,
  onSelectThread,
  onDeleteThread,
  onSelectCodeSession,
  onDeleteCodeSession,
  health,
  hardware,
  audit,
  onRefreshHealth,
  onOpenSettings,
  mcpCount,
}: SidebarProps) {
  const isCodeMode = activeTab === "code";
  const [filterOpen, setFilterOpen] = useState(false);
  const filter = useRef<HTMLInputElement>(null);
  useEffect(() => { if (filterOpen) filter.current?.focus(); }, [filterOpen]);
  useEffect(() => { onSearchChange(""); }, [isCodeMode, onSearchChange]);

  const projectMap = new Map(projects.map((p) => [p.id, p.name]));
  const query = searchQuery.trim().toLowerCase();
  const entries = (isCodeMode
    ? codeSessions.map((item) => ({
        ...item, model: item.modelSpec, directory: folderName(item.workspaceDir),
        running: item.runs.some((r) => r.status === "running"),
      }))
    : threads.map((item) => ({
        ...item, directory: projectMap.get(item.projectId ?? ""), running: false,
      })))
    .filter((item) => !query || [
      displayName(item.title, t), item.directory, item.model, formatShortModelBadge(item.model, externalProviders),
    ].some((v) => v?.toLowerCase().includes(query)));

  const canCreate = isCodeMode ? canCreateNewCodeChat : canCreateNewChat;
  const newLabel = isCodeMode ? t.newCodeChat : t.newChat;
  const filterLabel = isCodeMode ? t.filterCodeChats : t.filterChats;
  const removeLabel = isCodeMode ? t.deleteCodeChat : t.deleteChat;
  const ChatIcon = isCodeMode ? SquareTerminal : MessageSquare;
  const dotClass = !health ? "warn" : health.gatewayReachable && health.upstreamReachable
    ? "ok" : health.gatewayReachable ? "warn" : "err";
  const status = !health ? t.checkingApi : dotClass === "ok" ? t.apiOnline
    : dotClass === "warn" ? t.apiGatewayBusy : t.apiOffline;

  const gpu = hardware?.gpus[0];
  const memory = gpu && gpu.totalMb > 0
    ? { name: "VRAM", used: gpu.usedMb / 1024, total: gpu.totalMb / 1024 }
    : hardware && hardware.ramTotalGb > 0
      ? { name: "RAM", used: hardware.ramUsedGb, total: hardware.ramTotalGb } : null;
  const usage = memory ? Math.max(0, Math.min(memory.used / memory.total, 1)) : 0;
  const clearFilter = () => { onSearchChange(""); setFilterOpen(false); };

  return (
    <aside id="workspace-sidebar" className="sidebar" aria-label={t.workspaceNav}>
      <button type="button" className="new-chat-btn"
        onClick={isCodeMode ? onNewCodeChat : onNewChat} disabled={!canCreate}
        title={canCreate ? newLabel + " (Ctrl+N)" : isCodeMode ? t.alreadyInNewCodeChat : t.alreadyInNewChat}
        aria-label={newLabel} aria-keyshortcuts="Control+N Meta+N">
        <Plus size={18} strokeWidth={2} aria-hidden />
        <span>{newLabel}</span>
        <kbd className="kbd-hint">Ctrl N</kbd>
      </button>

      <nav className="workspace-nav" aria-label={t.workspaceNav}
        style={{ "--slot": destinations.findIndex(({ id }) => id === activeTab), "--slots": destinations.length } as CSSProperties}>
        {destinations.map(({ id, key, icon: Icon }) => (
          <button key={id} type="button" className="nav-tab"
            aria-current={activeTab === id ? "page" : undefined}
            aria-label={t[key]} title={t[key]} onClick={() => onSelectTab(id)}>
            <Icon size={17} strokeWidth={1.8} aria-hidden />
            <span>{t[key]}</span>
          </button>
        ))}
      </nav>

      <div className="sidebar-history">
        <div className="sidebar-section-row">
          {filterOpen ? (
            <input ref={filter} type="search" value={searchQuery} placeholder={filterLabel}
              aria-label={filterLabel} onChange={(e) => onSearchChange(e.target.value)}
              onKeyDown={(e) => { if (e.key === "Escape") clearFilter(); }} />
          ) : (
            <span className="sidebar-section-label">{isCodeMode ? t.recentCodeChats : t.recentChats}</span>
          )}
          <button type="button" className="btn-ghost" aria-label={filterOpen ? t.close : filterLabel}
            aria-expanded={filterOpen} title={filterOpen ? t.close : filterLabel}
            onClick={() => filterOpen ? clearFilter() : setFilterOpen(true)}>
            {filterOpen ? <X size={15} /> : <Search size={15} />}
          </button>
        </div>
        <div className="thread-list scroller">
          {!entries.length && <p>{isCodeMode ? t.noMatchingCodeChats : t.noMatchingChats}</p>}
          {entries.map((item) => {
            const title = displayName(item.title, t);
            const active = isCodeMode ? item.id === activeCodeSessionId : activeTab === "chat" && item.id === activeThreadId;
            const meta = [formatShortModelBadge(item.model, externalProviders),
              t.effortLabels[item.effort] || item.effort, item.directory].filter(Boolean).join("  ·  ");
            return (
              <div key={item.id} className={active ? "thread-item active" : "thread-item"}>
                <button type="button" className="thread-item-main" aria-current={active || undefined}
                  title={title + "\n" + meta}
                  onClick={() => {
                    if (isCodeMode) onSelectCodeSession(item.id);
                    else onSelectThread(item.id);
                  }}>
                  {item.running ? <span className="health-dot warn pulse-dot" /> : <ChatIcon size={14} aria-hidden />}
                  <span className="thread-title">{title}</span>
                  <span className="thread-meta">{meta}</span>
                </button>
                <button type="button" className="thread-delete" title={removeLabel}
                  aria-label={removeLabel + " " + title}
                  onClick={() => isCodeMode ? onDeleteCodeSession(item.id) : onDeleteThread(item.id)}>
                  <Trash2 size={14} />
                </button>
              </div>
            );
          })}
        </div>
      </div>

      <div className="sidebar-footer">
        <div className="system-status">
          <div className="health-pill" title={health?.error || status}>
            <span className={"health-dot " + dotClass} />
            <span>{status}</span>
            <button type="button" className="btn-ghost" onClick={onRefreshHealth} aria-label={t.refreshStatus} title={t.refreshStatus}>
              <RefreshCw size={13} />
            </button>
          </div>
          <button type="button" className="sidebar-telemetry" onClick={() => onSelectTab("models")} title={t.modelsSubtitle}>
            <span><Cpu size={13} />{memory ? memory.name + "  " + memory.used.toFixed(1) + " / " + +memory.total.toFixed(1) + " GB" : "GPU / RAM"}</span>
            {memory && <span className="memory-track" aria-hidden><span style={{ width: (usage * 100) + "%" }} /></span>}
            {audit && <span className={audit.cloudRequests ? "network-active" : ""}><ShieldCheck size={13} />{t.shell.cloud}<b>{audit.cloudRequests}</b></span>}
          </button>
        </div>
        <button type="button" className="sidebar-settings-btn" onClick={onOpenSettings} title={t.settingsAndMcp} aria-label={t.settingsAndMcp}>
          <Settings size={17} />
          <span>{t.settingsAndMcp}</span>
          {mcpCount > 0 && <small>{mcpCount} {t.mcpUnit}</small>}
        </button>
      </div>
    </aside>
  );
}
