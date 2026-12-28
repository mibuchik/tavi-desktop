import {
  ArrowUpRight, BookOpen, Boxes, CalendarDays, ChartColumn, Check, ChevronRight, Cloud,
  Code2, Database, FileText, FolderOpen, GitPullRequest, Layers, Loader2, Mail,
  MessagesSquare, Palette, Puzzle, RefreshCw, Search, Shield, Unplug, X, PanelsTopLeft, Clapperboard,
  ListChecks, Component, Network, Paintbrush, FileStack, Triangle, FolderKanban, ClipboardList,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import type { UiStrings } from "../lib/i18n";
import { pluginCategory, pluginNotice, pluginTitle, searchPlugins } from "../lib/pluginCatalog";
import type { DesktopPlugin, PluginBridge, PluginListing, PluginPreview, PluginTarget, PluginVendor } from "../lib/plugins";
import type { AppLanguage } from "../lib/types";
import { PluginInspector } from "./PluginInspector";
import { SelectMenu } from "./SelectMenu";
import "../styles/plugins.css";

interface StoreSectionsProps {
  t: UiStrings;
  onSwitch: (plugins: boolean) => void;
  plugins: boolean;
}

export function StoreSections({ t, plugins, onSwitch }: StoreSectionsProps) {
  return <div className="plugin-sections">
    <h1>{t.tabStore}</h1>
    <div role="group" aria-label={t.tabStore}>
      <button type="button" aria-pressed={!plugins} onClick={() => onSwitch(false)}><Layers size={14} />{t.ovSkills}</button>
      <button type="button" aria-pressed={plugins} onClick={() => onSwitch(true)}><Puzzle size={14} />{t.storePlugins}</button>
    </div>
  </div>;
}

function PluginIcon({ item }: { item: PluginListing }) {
  const value = item.name + " " + item.category.toLowerCase();
  const Icon = /linear|tasks|todo/.test(value) ? ListChecks : /atlassian|jira/.test(value) ? FolderKanban :
    /sharepoint/.test(value) ? FileStack : /notion/.test(value) ? ClipboardList :
    /canva/.test(value) ? Paintbrush : /figma/.test(value) ? Component : /remotion|hyperframes/.test(value) ? Clapperboard :
    /vercel/.test(value) ? Triangle : /cloudflare/.test(value) ? Network : /playwright|browser/.test(value) ? PanelsTopLeft :
    /calendar/.test(value) ? CalendarDays : /mail/.test(value) ? Mail :
    /drive|cloud|storage|dropbox/.test(value) ? Cloud : /github|gitlab|commit/.test(value) ? GitPullRequest :
    /research|learn|education/.test(value) ? BookOpen : /design|creativ/.test(value) ? Palette :
    /database|airtable/.test(value) ? Database : /communication|chat/.test(value) ? MessagesSquare :
    /security/.test(value) ? Shield : /develop|testing/.test(value) ? Code2 :
    /analytics|data|finance|monitor/.test(value) ? ChartColumn : /productivity/.test(value) ? FileText : Boxes;
  const tint = Array.from(item.name).reduce((sum, char) => sum + char.charCodeAt(0), 0) % 5;
  return <span className="plugin-icon" data-tint={tint} aria-hidden><Icon size={19} strokeWidth={1.8} /></span>;
}

type Source = PluginVendor | "installed";
type Drawer =
  | { state: "loading"; item?: PluginListing }
  | { state: "notice"; item?: PluginListing; message: string }
  | { state: "ready"; item: PluginListing; preview: PluginPreview };

interface Props extends Omit<StoreSectionsProps, "plugins"> {
  language: AppLanguage;
  installed: DesktopPlugin[];
  api: PluginBridge;
  onChanged: () => Promise<void>;
  onUse: (label: string, target: PluginTarget) => void;
}

export function PluginStoreView({ language, t, api, installed, onChanged, onSwitch, onUse }: Props) {
  const ru = language === "ru";
  const [source, setSource] = useState<Source>(() => {
    const requested = new URLSearchParams(window.location.search).get("pluginSource");
    return requested === "claude" || requested === "installed" ? requested : "openai";
  });
  const [entries, setEntries] = useState<PluginListing[]>([]);
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("");
  const [refresh, setRefresh] = useState(0);
  const [loading, setLoading] = useState(false);
  const [catalogError, setCatalogError] = useState("");
  const [drawer, setDrawer] = useState<Drawer>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const catalog = useRef<HTMLDivElement>(null);
  const opener = useRef<HTMLButtonElement | null>(null);
  const close = useRef<HTMLButtonElement>(null);
  const generation = useRef(0);
  const force = useRef(false);
  const open = Boolean(drawer);

  useEffect(() => {
    if (source === "installed") { setLoading(false); return; }
    let cancelled = false;
    setLoading(true);
    setCatalogError("");
    // React StrictMode replays initial effects. Only fetch for the active catalog.
    void Promise.resolve().then(async () => {
      if (cancelled) return;
      const reload = force.current;
      force.current = false;
      try {
        const data = await api.browse(source, reload);
        if (!cancelled) setEntries(data);
      } catch (reason) {
        if (!cancelled) setCatalogError(pluginNotice(reason, language));
      } finally {
        if (!cancelled) setLoading(false);
      }
    });
    return () => { cancelled = true; };
  }, [source, api, language, refresh]);

  useEffect(() => {
    if (!open) return;
    close.current?.focus({ preventScroll: true });
    // Opening the inspector changes the number of columns. Keep the chosen card visible.
    opener.current?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [open, drawer?.item?.id]);

  const listing = source === "installed" ? installed : entries;
  const byId = useMemo(() => new Map(installed.map((item) => [item.id, item])), [installed]);
  const categories = useMemo(() => [...new Set(listing.map((item) => item.category).filter(Boolean))], [listing]);
  const filtered = useMemo(() => searchPlugins(listing, query, category, language), [listing, query, category, language]);
  const selectedId = drawer?.item?.id;
  const dismiss = (restore = true) => {
    generation.current++;
    setDrawer(undefined);
    setError("");
    if (restore) requestAnimationFrame(() => {
      opener.current?.focus({ preventScroll: true });
      opener.current?.scrollIntoView({ block: "nearest", inline: "nearest" });
    });
  };

  const clearFilters = () => {
    setQuery("");
    setCategory("");
    catalog.current?.scrollTo({ top: 0 });
    dismiss(false);
  };
  const choose = (next: Source) => {
    if (next !== source) {
      setEntries([]);
      setCatalogError("");
      setLoading(next !== "installed");
      setSource(next);
    }
    clearFilters();
  };
  const reload = () => {
    dismiss(false);
    if (source === "installed") { void onChanged().catch((reason: unknown) => setCatalogError(pluginNotice(reason, language))); return; }
    force.current = true;
    setRefresh((value) => value + 1);
  };

  const inspect = async (button: HTMLButtonElement, item?: PluginListing) => {
    opener.current = button;
    const request = ++generation.current;
    setError("");
    if (item?.unavailable) {
      setDrawer({ state: "notice", item, message: pluginNotice(item.unavailable, language) });
      return;
    }
    setDrawer({ state: "loading", item });
    try {
      const preview = item
        ? await api.preview(item.id, source === "installed" ? "installed" : "catalog")
        : await api.pickFolder();
      if (generation.current !== request) return;
      if (!preview) { dismiss(); return; }
      setDrawer({ state: "ready", preview, item: preview.bundle });
    } catch (reason) {
      if (generation.current === request) setDrawer({ state: "notice", item, message: pluginNotice(reason, language) });
    }
  };

  const change = async (invoke: () => Promise<PluginPreview | null>) => {
    if (busy) return;
    const request = generation.current;
    setBusy(true);
    setError("");
    try {
      const preview = await invoke();
      if (generation.current === request) {
        if (preview) setDrawer({ state: "ready", item: preview.bundle, preview });
        else dismiss();
      }
      await onChanged();
    } catch (reason) {
      if (generation.current === request) setError(pluginNotice(reason, language));
    } finally {
      setBusy(false);
    }
  };

  const searchLabel = ru ? "Поиск плагинов" : "Search plugins";
  const folderLabel = ru ? "Из папки" : "From folder";
  const sourceLabel = source === "installed" ? "Tavi Desktop" :
    source === "claude" ? "GitHub · anthropics/claude-plugins-official" : "GitHub · openai/plugins";
  const provider = (entry: PluginListing) => {
    const format = entry.vendor === "claude" ? "Claude" : "OpenAI";
    return entry.id.startsWith("local-") ? (ru ? "Из папки" : "Local") + " · " + format : format;
  };
  return (
    <section className="view-pane store-view plugin-store" aria-label={t.storePlugins}
      onKeyDown={(event) => {
        if (open && event.key === "Escape" && !event.defaultPrevented && !event.nativeEvent.isComposing &&
            !document.querySelector("dialog[open], :popover-open")) {
          event.preventDefault();
          dismiss();
        }
      }}>
      <header className="view-header store-topbar">
        <div>
          <StoreSections t={t} plugins onSwitch={onSwitch} />
          <p>{api.demo ? (ru ? "Демонстрация · без доступа к сети и файлам" : "Demo · no network or file access") : sourceLabel}</p>
        </div>
        <div className="store-topbar-right">
          <button type="button" className="btn-secondary plugin-folder" disabled={busy || api.demo}
            onClick={(event) => void inspect(event.currentTarget)}
            title={api.demo ? (ru ? "Доступно в Desktop" : "Available in Desktop") : "plugin.json · .codex-plugin · .claude-plugin"}>
            <FolderOpen size={15} />{folderLabel}
          </button>
          <button type="button" className="btn-ghost" aria-label={t.refresh} title={t.refresh}
            disabled={loading || busy} onClick={reload}><RefreshCw size={14} className={loading ? "spin-icon" : ""} /></button>
        </div>
      </header>
      <nav className="store-cats-bar plugin-filters" aria-label={ru ? "Источники плагинов" : "Plugin sources"}>
        {(["openai", "claude", "installed"] as const).map((key) =>
          <button type="button" className="store-filter" aria-pressed={source === key} onClick={() => choose(key)} key={key}>
            {key === "installed" ? t.storeInstalledFilter : key === "openai" ? "OpenAI" : "Claude"}
            {key === "installed" ? <span>{installed.length}</span> : source === key && !loading && !!listing.length && <span>{listing.length}</span>}
          </button>)}
        {categories.length > 1 && <SelectMenu className="store-category-menu" value={category} ariaLabel={t.storeTopics}
          options={[{ value: "", label: t.storeTopics }, ...categories.map((value) => ({ value, label: pluginCategory(value, language) }))]}
          onChange={(value) => { setCategory(value); dismiss(false); catalog.current?.scrollTo({ top: 0 }); }} />}
        <div className="store-search-box"><Search size={15} />
          <input type="search" value={query} maxLength={256} aria-label={searchLabel} placeholder={searchLabel}
            onChange={(event) => { setQuery(event.target.value); dismiss(false); catalog.current?.scrollTo({ top: 0 }); }} />
        </div>
      </nav>

      <div className="store-split">
        <div className="store-catalog scroller" ref={catalog} aria-busy={loading}>
          <div className="store-catalog-inner">
            <div className="plugin-source">
              <div>
                <h2>{source === "installed" ? (ru ? "Мои плагины" : "My plugins") : source === "openai" ? "ChatGPT / Codex · OpenAI" : "Claude Code"}</h2>
                <p>{source === "installed"
                  ? (ru ? "Выберите плагин, чтобы подключить MCP или вставить команду." : "Select a plugin to connect MCP or insert a command.")
                  : source === "openai"
                    ? (ru ? "Локальные пакеты OpenAI. Подключения к аккаунтам остаются в ChatGPT." :
                      "Local OpenAI packages. Account connections stay in ChatGPT.")
                    : (ru ? "Пакеты из каталога Anthropic. Проверьте автора и состав перед установкой." :
                      "Packages from Anthropic’s catalog. Check the publisher and contents before installing.")}</p>
              </div>
              {source === "openai" && <a href="https://chatgpt.com/plugins" rel="noreferrer" target="_blank">
                {ru ? "Каталог ChatGPT" : "ChatGPT directory"}<ArrowUpRight size={14} /></a>}
            </div>
            {!loading && listing[0]?.revision === "" && listing[0].unavailable &&
              <div className="plugin-limit" role="status">{pluginNotice(listing[0].unavailable, language)}</div>}
            {loading ? <div className="store-state-box" role="status"><Loader2 size={18} className="spin-icon" />
              {ru ? "Загружаю каталог…" : "Loading catalog…"}</div>
              : catalogError ? <div className="store-state-box" role="alert">
                <Unplug size={20} /><strong>{ru ? "Не удалось открыть каталог" : "Could not open the catalog"}</strong>
                <span>{catalogError}</span>
                <button type="button" className="btn-secondary" onClick={reload}><RefreshCw size={13} />{t.storeRetry}</button>
              </div>
              : filtered.length === 0 ? <div className="store-state-box" role="status">
                <Puzzle size={20} />
                {source === "installed" && !installed.length
                  ? (ru ? "Установите плагин из каталога или выберите папку на компьютере." : "Install a plugin from a catalog or select a local folder.")
                  : (ru ? "По этому запросу плагинов нет." : "No plugins match your search.")}
                {query || category ? <button type="button" className="btn-secondary" onClick={clearFilters}>
                  {ru ? "Сбросить фильтры" : "Clear filters"}</button> : null}
              </div>
              : <div className="store-grid plugin-grid">
                {filtered.map((item) => {
                  const local = byId.get(item.id);
                  const label = pluginTitle(item);
                  return <button type="button" key={item.id}
                    className={`store-card plugin-card ${selectedId === item.id ? "active" : ""}`}
                    aria-expanded={selectedId === item.id} aria-label={label} disabled={busy}
                    onClick={(event) => void inspect(event.currentTarget, item)}>
                    <span className="plugin-row">
                      <PluginIcon item={item} />
                      <span className="plugin-name">
                        <strong>{label}</strong>
                        <small>{source === "installed" ? provider(item) + " · " : ""}{pluginCategory(item.category, language)}</small>
                      </span>
                      <ChevronRight size={16} aria-hidden />
                    </span>
                    {item.description && <span className="store-card-desc">{item.description}</span>}
                    {(local || item.unavailable || (!api.demo && item.author)) && <span className="plugin-meta">
                      {!api.demo && item.author && <span>{item.author}</span>}
                      {local ? <span className="plugin-status" data-active={local.enabled}><Check size={12} />
                        {local.enabled ? (ru ? "Включён" : "Enabled") : (ru ? "Выключен" : "Disabled")}</span> :
                        item.unavailable && <span>{ru ? "Только просмотр" : "Preview only"}</span>}
                    </span>}
                  </button>;
                })}
              </div>}
          </div>
        </div>
        {drawer && <aside className="store-preview-pane plugin-preview" aria-label={drawer.item ? pluginTitle(drawer.item) : folderLabel}>
          <header className="plugin-preview-header">
            <Puzzle size={16} /><h2>{drawer.item ? pluginTitle(drawer.item) : folderLabel}</h2>
            <button ref={close} type="button" className="btn-ghost" aria-label={ru ? "Закрыть просмотр" : "Close preview"}
              onClick={() => dismiss()}><X size={16} /></button>
          </header>
          {drawer.state === "loading" ? <div className="store-state-box" role="status">
            <Loader2 size={18} className="spin-icon" />{ru ? "Проверяю состав пакета…" : "Checking package contents…"}
          </div> : drawer.state === "notice" ? <div className="store-state-box" role="alert">
            <Unplug size={18} /><span>{drawer.message}</span>
            {!drawer.item?.unavailable && <button type="button" className="btn-secondary" onClick={() => {
              if (opener.current) void inspect(opener.current, drawer.item);
            }}>{t.storeRetry}</button>}
          </div> : <PluginInspector key={drawer.preview.bundle.digest + drawer.item.id} preview={drawer.preview}
            language={language} t={t} api={api} busy={busy} error={error} onChange={(invoke) => void change(invoke)} onUse={onUse} />}
        </aside>}
      </div>
    </section>
  );
}
