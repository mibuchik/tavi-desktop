import {
  ArrowDown, ArrowUp, CornerDownLeft, FolderKanban, MessageSquare, Minus, Moon, PanelLeftClose,
  PanelLeftOpen, Plus, Search, Settings, Square, SquareTerminal, Sun, X, type LucideIcon,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { localModelLabel } from "../lib/modelSelection";
import type { UiStrings } from "../lib/i18n";
import type { AppTheme, ChatThread, CodeSession, NavTab, Project, TaviDesktopBridge } from "../lib/types";
import { destinations, displayName, filterCommands, folderName, isLightTheme, nextAppearance } from "../lib/workspace";
import { AperfoldMark } from "./BrandMarks";

interface WorkspaceBarProps {
  t: UiStrings;
  tab: NavTab;
  collapsed: boolean;
  theme: AppTheme;
  threads: ChatThread[];
  sessions: CodeSession[];
  projects: Project[];
  onTheme: (next: AppTheme) => void;
  onCollapse: () => void;
  onSettings: () => void;
  onNewChat: () => void;
  onNewCodeChat: () => void;
  onTab: (tab: NavTab) => void;
  onThread: (id: string) => void;
  onSession: (id: string) => void;
  onProject: (id: string) => void;
  onWindow: TaviDesktopBridge["windowControl"];
}

interface Command {
  id: string;
  icon: LucideIcon;
  title: string;
  detail: string;
  keywords?: string;
  shortcut?: string;
  run: () => void;
}

function CommandMenu({ t, commands, close }: { t: UiStrings; commands: Command[]; close: () => void }) {
  const [query, setQuery] = useState("");
  const [index, setIndex] = useState(0);
  const dialog = useRef<HTMLDialogElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const items = useMemo(() => filterCommands(commands, query), [commands, query]);
  const active = Math.min(index, Math.max(0, items.length - 1));

  useEffect(() => {
    const el = dialog.current!;
    el.showModal();
    input.current?.focus();
    return () => el.close();
  }, []);

  useEffect(() => {
    list.current?.children[active]?.scrollIntoView({ block: "nearest" });
  }, [active, query]);

  const choose = (item: Command) => {
    dialog.current?.close();
    close();
    item.run();
  };

  function handleKeys(e: KeyboardEvent<HTMLInputElement>) {
    if (e.nativeEvent.isComposing || !items.length) return;
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      const step = e.key === "ArrowDown" ? 1 : -1;
      setIndex((active + step + items.length) % items.length);
    } else if (e.key === "Enter") {
      e.preventDefault();
      choose(items[active]);
    }
  }

  return (
    <dialog ref={dialog} className="command-menu" aria-label={t.shell.find}
      onCancel={(e) => { e.preventDefault(); close(); }}
      onClick={(e) => { if (e.target === e.currentTarget) close(); }}>
      <div className="command-sheet">
        <div className="command-query">
          <Search size={19} aria-hidden />
          <input ref={input} role="combobox" autoComplete="off" spellCheck={false}
            aria-controls="command-options" aria-expanded="true" aria-autocomplete="list"
            aria-activedescendant={items.length ? "command-option-" + active : undefined}
            aria-label={t.shell.find} placeholder={t.shell.searchPlaceholder} value={query}
            onChange={(e) => { setQuery(e.target.value); setIndex(0); }} onKeyDown={handleKeys} />
          <button type="button" aria-label={t.close} className="btn-ghost" onClick={close}>Esc</button>
        </div>
        <div id="command-options" className="command-results scroller" role="listbox" ref={list} aria-label={t.shell.find}>
          {items.map((entry, i) => (
            <div key={entry.id} role="option" aria-selected={i === active} id={"command-option-" + i}
              onPointerMove={() => setIndex(i)}
              onMouseDown={(e) => e.preventDefault()} onClick={() => choose(entry)}>
              <entry.icon size={17} aria-hidden />
              <span className="command-name">{entry.title}</span>
              <span className="command-detail">{entry.detail}</span>
              {entry.shortcut ? <kbd>{entry.shortcut}</kbd> : i === active ? <CornerDownLeft size={15} aria-hidden /> : null}
            </div>
          ))}
        </div>
        {!items.length && <p role="status">{t.shell.noMatch}</p>}
        <div className="command-help">
          <ArrowUp size={12} aria-hidden /><ArrowDown size={12} aria-hidden /> {t.shell.navigate}
          <CornerDownLeft size={13} aria-hidden /> {t.shell.go}
        </div>
      </div>
    </dialog>
  );
}

export function WorkspaceBar(props: WorkspaceBarProps) {
  const { t, tab, collapsed, theme, onCollapse, onWindow } = props;
  const [open, setOpen] = useState(false);
  const [lightOS, setLightOS] = useState(() => matchMedia("(prefers-color-scheme: light)").matches);
  const lastDark = useRef<AppTheme>("warm-charcoal");
  useEffect(() => {
    if (theme === "linear-graphite" || theme === "warm-charcoal") lastDark.current = theme;
  }, [theme]);

  useEffect(() => {
    const mq = matchMedia("(prefers-color-scheme: light)");
    const changed = () => setLightOS(mq.matches);
    mq.addEventListener("change", changed);
    return () => mq.removeEventListener("change", changed);
  }, []);

  useEffect(() => {
    function key(event: globalThis.KeyboardEvent) {
      if (event.isComposing || event.defaultPrevented || !(event.metaKey || event.ctrlKey) || event.altKey || event.shiftKey) return;
      if (!open && document.querySelector("dialog[open]")) return;
      if (event.code === "KeyK" || event.key.toLowerCase() === "k") {
        event.preventDefault();
        setOpen((v) => !v);
      } else if (!open && (event.code === "KeyB" || event.key.toLowerCase() === "b")) {
        event.preventDefault();
        onCollapse();
      }
    }
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [open, onCollapse]);

  const light = isLightTheme(theme, lightOS);
  const toggleLabel = collapsed ? t.shell.showSidebar : t.shell.hideSidebar;
  const appearance = light ? t.shell.nextDark : t.shell.nextLight;
  const ThemeIcon = light ? Moon : Sun;
  const toggleTheme = () => props.onTheme(nextAppearance(theme, lightOS, lastDark.current));
  const ToggleIcon = collapsed ? PanelLeftOpen : PanelLeftClose;

  function buildCommands(): Command[] {
    const projects = new Map(props.projects.map((p) => [p.id, p.name]));
    const recent = [
      ...props.threads.map((chat) => ({
        id: "chat-" + chat.id, icon: MessageSquare, updated: chat.updatedAt,
        title: displayName(chat.title, t), detail: projects.get(chat.projectId ?? "") ?? t.tabChat,
        keywords: [chat.model, localModelLabel(chat.model)].join(" "), run: () => props.onThread(chat.id),
      })),
      ...props.sessions.map((item) => ({
        id: "code-" + item.id, icon: SquareTerminal, updated: item.updatedAt,
        title: displayName(item.title, t), detail: folderName(item.workspaceDir) || t.tabCode,
        keywords: [item.workspaceDir, item.modelSpec, localModelLabel(item.modelSpec)].join(" "), run: () => props.onSession(item.id),
      })),
    ].sort((a, b) => b.updated - a.updated);
    const action = { detail: t.shell.actions };
    return [
      { id: "new", icon: Plus, title: t.newChat, ...action, shortcut: tab !== "code" ? "Ctrl N" : undefined, run: props.onNewChat },
      { id: "new-code", icon: SquareTerminal, title: t.newCodeChat, ...action, shortcut: tab === "code" ? "Ctrl N" : undefined, run: props.onNewCodeChat },
      ...recent.slice(0, 4),
      ...destinations.map(({ id, key, icon }) => ({ id, title: t[key], icon, detail: t.workspaceNav, keywords: id, run: () => props.onTab(id) })),
      { id: "settings", icon: Settings, title: t.settingsAndMcp, ...action, run: props.onSettings },
      { id: "theme", icon: ThemeIcon, title: appearance, ...action, keywords: t.themeHeading, run: toggleTheme },
      { id: "collapse", icon: ToggleIcon, title: toggleLabel, ...action, shortcut: "Ctrl B", run: onCollapse },
      ...props.projects.map((project) => ({
        id: "project-" + project.id, icon: FolderKanban, title: project.name, detail: t.tabProjects,
        keywords: project.description, run: () => props.onProject(project.id),
      })),
      ...recent.slice(4),
    ];
  }

  return (
    <>
      <header className="titlebar">
        <div className="titlebar-left">
          <div className="titlebar-brand">
            <AperfoldMark size={35} />
            <span>{t.appName}<small>Aperfold</small></span>
          </div>
          <button type="button" className="win-btn sidebar-toggle" aria-label={toggleLabel} aria-controls="workspace-sidebar"
            aria-expanded={!collapsed} aria-keyshortcuts="Control+B Meta+B" title={toggleLabel + " (Ctrl+B)"} onClick={onCollapse}>
            <ToggleIcon size={17} aria-hidden />
          </button>
        </div>
        <button type="button" className="command-trigger" aria-haspopup="dialog" aria-keyshortcuts="Control+K Meta+K" onClick={() => setOpen(true)}>
          <Search size={14} aria-hidden /><span>{t.shell.find}</span><kbd>Ctrl K</kbd>
        </button>
        <div className="titlebar-actions">
          <button type="button" className="win-btn appearance-toggle" title={appearance} aria-label={appearance} onClick={toggleTheme}>
            <ThemeIcon size={17} aria-hidden />
          </button>
          <button type="button" className="win-btn" onClick={() => void onWindow("minimize")} aria-label={t.minimize}><Minus size={15} /></button>
          <button type="button" className="win-btn" onClick={() => void onWindow("maximize")} aria-label={t.maximize}><Square size={12} /></button>
          <button type="button" className="win-btn close" onClick={() => void onWindow("close")} aria-label={t.close}><X size={15} /></button>
        </div>
      </header>
      {open && <CommandMenu commands={buildCommands()} t={t} close={() => setOpen(false)} />}
    </>
  );
}
