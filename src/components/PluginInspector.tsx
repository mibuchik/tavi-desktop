import {
  ArrowUpRight, Braces, Check, ChevronRight, Clipboard, Code2, Download, FileText, Loader2, MessageSquare,
  Play, Plug, Power, ShieldCheck, Trash2, Unplug,
} from "lucide-react";
import { useState } from "react";
import type { UiStrings } from "../lib/i18n";
import { pluginNotice } from "../lib/pluginCatalog";
import {
  describePluginServer, hasPluginFeatures, pluginServerName, pluginShortcuts,
  type PluginBridge, type PluginBundle, type PluginPreview, type PluginTarget, type PluginToolResult,
} from "../lib/plugins";
import type { AppLanguage, McpServerStatus } from "../lib/types";
import { SelectMenu } from "./SelectMenu";

interface Props {
  t: UiStrings;
  language: AppLanguage;
  api: PluginBridge;
  preview: PluginPreview;
  busy: boolean;
  error: string;
  onChange: (request: () => Promise<PluginPreview | null>) => void;
  onUse: (label: string, target: PluginTarget) => void;
}

function ToolConsole({ api, language, t, preview, status, server }: Pick<Props, "api" | "language" | "t" | "preview"> &
  { status: McpServerStatus; server: string }) {
  const ru = language === "ru";
  const [selected, setSelected] = useState(status.tools[0]?.name ?? "");
  const [input, setInput] = useState("{}");
  const [running, setRunning] = useState(false);
  const [result, setResult] = useState<PluginToolResult>();
  const [copied, setCopied] = useState(false);
  const tool = status.tools.find((item) => item.name === selected);
  if (!tool) return <p>{ru ? "Сервер не объявил инструменты." : "The server did not advertise any tools."}</p>;
  const { id, digest } = preview.bundle;
  const call = async () => {
    setResult(undefined);
    setCopied(false);
    setRunning(true);
    try {
      setResult(await api.call(id, digest, server, selected, input));
    } catch (reason) {
      setResult({ isError: true, text: pluginNotice(reason, language) });
    } finally {
      setRunning(false);
    }
  };
  return (
    <div className="plugin-console">
      <div inert={running}>
        <SelectMenu value={selected} ariaLabel={ru ? "Инструмент MCP" : "MCP tool"} variant="field"
          options={status.tools.map((item) => ({ value: item.name, label: item.name }))}
          onChange={(value) => { setSelected(value); setInput("{}"); setResult(undefined); setCopied(false); }} />
      </div>
      {tool.description && <p>{tool.description}</p>}
      <details>
        <summary><Braces size={14} /> {ru ? "Схема аргументов" : "Input schema"}</summary>
        <pre className="scroller" tabIndex={0}>{JSON.stringify(tool.inputSchema, null, 2)}</pre>
      </details>
      <label>{ru ? "Аргументы JSON" : "JSON arguments"}
        <textarea value={input} disabled={running} className="scroller" spellCheck={false} rows={4} maxLength={8192}
          onChange={(event) => { setInput(event.target.value); setResult(undefined); }} />
      </label>
      <button type="button" className="btn-secondary" disabled={running || !input.trim()} onClick={() => void call()}>
        {running ? <Loader2 size={13} className="spin-icon" /> : <Play size={13} />}
        {ru ? "Проверить и вызвать" : "Review and call"}
      </button>
      {result && <div className="plugin-result" role="status" data-error={result.isError}>
        <div className="plugin-inline"><strong>{result.isError ? (ru ? "Ошибка" : "Error") : (ru ? "Ответ" : "Result")}</strong>
          <button type="button" className="btn-ghost" onClick={() => {
            void navigator.clipboard.writeText(result.text).then(() => setCopied(true)).catch(() => setCopied(false));
          }}>{copied ? <Check size={13} /> : <Clipboard size={13} />}{t.copy}</button>
        </div>
        <pre className="scroller" tabIndex={0}>{result.text}</pre>
      </div>}
    </div>
  );
}

function PluginFiles({ bundle, t, enabled, language, onUse }: Pick<Props, "t" | "language" | "onUse"> &
  { bundle: PluginBundle; enabled: boolean }) {
  const ru = language === "ru";
  const shortcuts = pluginShortcuts(bundle);
  const byPath = new Map(shortcuts.map((shortcut) => [shortcut.file, shortcut]));
  const [path, setPath] = useState(shortcuts[0]?.file ?? bundle.files[0]?.path ?? "");
  const selected = bundle.files.find((file) => file.path === path);
  const shortcut = byPath.get(path);
  if (!selected) return null;
  const labels = ru ? { command: "Команда", agent: "Инструкция агента", skill: "Навык" }
    : { command: "Command", agent: "Agent prompt", skill: "Skill" };
  return (
    <section className="plugin-files">
      <h3><FileText size={15} />{t.storePreviewFilesTitle}<span>{bundle.files.length}</span></h3>
      <SelectMenu value={path} ariaLabel={t.storePreviewFilesTitle} variant="field" placement="up"
        options={bundle.files.map((file) => {
          const item = byPath.get(file.path);
          return { value: file.path, label: item?.label ?? file.path, description: item && labels[item.kind] };
        })} onChange={setPath} />
      <code>{path}</code>
      {shortcut && <div className="plugin-template">
        <span>{labels[shortcut.kind]}</span>
        <code>{shortcut.label}</code>
        {enabled && <div className="plugin-targets">
          <span>{ru ? "Вставить в черновик" : "Insert in draft"}</span>
          {shortcut.kind === "command" && <button type="button" className="btn-secondary"
            onClick={() => onUse(shortcut.label, "chat")}><MessageSquare size={13} />{t.tabChat}</button>}
          <button type="button" className="btn-secondary" onClick={() => onUse(shortcut.label, "code")}>
            <Code2 size={14} />{t.tabCode}
          </button>
        </div>}
      </div>}
      <pre key={path} className="scroller" tabIndex={0}>{selected.content}</pre>
    </section>
  );
}

export function PluginInspector({ t, language, api, preview, busy, onChange, onUse, error }: Props) {
  const { bundle, installed, receipt } = preview;
  const { id, digest, servers, skills, commands, agents } = bundle;
  const matches = installed?.digest === digest;
  const enabled = matches && installed?.enabled === true;
  const ru = language === "ru";
  const incompatible = !hasPluginFeatures(bundle);
  const sourceIsWeb = /^https:\/\/github\.com\//.test(bundle.source);
  const flags = [
    { name: "MCP", count: servers.length }, { name: ru ? "Команды" : "Commands", count: commands.length },
    { name: ru ? "Агенты" : "Agents", count: agents.length }, { name: t.ovSkills, count: skills.length },
  ].filter((item) => item.count > 0);

  return (
    <>
      <div className="store-preview-actions plugin-actions" aria-busy={busy}>
        {receipt && <button type="button" className="btn-primary plugin-install" disabled={busy}
          onClick={() => onChange(() => api.install(receipt))}>
          <Download size={14} /> {installed ? t.storeUpdate : t.storeInstall}
        </button>}
        {matches && <>
          <button type="button" className={enabled ? "btn-secondary" : "btn-primary"} disabled={busy}
            onClick={() => onChange(() => api.change(id, digest, enabled ? "disable" : "enable"))}>
            <Power size={14} />{enabled ? t.disable : t.enable}
          </button>
          <button type="button" className="btn-ghost plugin-remove" disabled={busy}
            onClick={() => onChange(() => api.change(id, digest, "remove"))}>
            <Trash2 size={14} />{t.storeUninstall}
          </button>
        </>}
        {busy ? <Loader2 size={15} className="spin-icon" /> :
          <span className="plugin-status" data-active={enabled}>{incompatible
            ? (ru ? "Только просмотр" : "Preview only")
            : matches ? (enabled ? (ru ? "Включён" : "Enabled") : (ru ? "Выключен" : "Disabled"))
            : (ru ? "Установка без запуска" : "Installs disabled")}</span>}
      </div>
      {error && <div role="alert" className="store-error-banner">{error}</div>}
      <div className="store-preview-scroll plugin-detail scroller" tabIndex={0}>
        <section className="plugin-summary">
          <div className="plugin-inline">
            <code>{id}</code>{bundle.version && <span>{bundle.version}</span>}
          </div>
          {bundle.description && <p>{bundle.description}</p>}
          {bundle.author && <p>{bundle.author}</p>}
          {flags.length > 0 && <div className="plugin-counts">{flags.map((flag) =>
            <span className="chip" key={flag.name}>{flag.name} · {flag.count}</span>)}</div>}
          <details>
            <summary><ShieldCheck size={15} />{ru ? "Источник и контрольная сумма" : "Source and checksum"}</summary>
            {sourceIsWeb ? <a href={bundle.source} target="_blank" rel="noreferrer">
              {bundle.source}<ArrowUpRight size={12} /></a> : <code>{bundle.source}</code>}
            {!api.demo && <code>SHA-256 {digest}</code>}
          </details>
          {installed && !matches && <p className="plugin-caution">
            {ru ? "Обновление отключит плагин и закроет действующие подключения." :
              "Updating disables the plugin and closes its active connections."}
          </p>}
        </section>
        {bundle.apps.length > 0 && <section className="plugin-apps">
          <h3>{ru ? "Приложения ChatGPT" : "ChatGPT apps"}</h3>
          <p>{bundle.apps.join(" · ")}</p>
          <p>{ru ? "Доступ к аккаунтам остаётся в ChatGPT. Этот пакет его не переносит." :
            "Account access stays in ChatGPT. This package does not transfer it."}</p>
        </section>}
        {bundle.warnings.length > 0 && <details className="plugin-notes" open={!matches || incompatible}>
          <summary><ChevronRight size={14} />{ru ? "Что важно знать" : "Compatibility notes"} · {bundle.warnings.length}</summary>
          <ul>{bundle.warnings.map((warning) => <li key={warning}>{pluginNotice(warning, language)}</li>)}</ul>
        </details>}
        {servers.length > 0 && <section className="plugin-servers">
          <h3><Plug size={15} />{t.ovMcpSection}</h3>
          <p>{ru ? "Каждое подключение и каждый вызов требуют подтверждения." :
            "Each connection and tool call requires approval."}</p>
          {servers.map((server) => {
            const status = preview.servers.find((item) => item.name === pluginServerName(id, server.name));
            const online = status?.connected === true;
            return <article key={server.name} className="plugin-server">
              <div className="plugin-inline">
                <strong>{server.name}</strong><span>{server.type === "http" ? "HTTPS" : server.type}</span>
              </div>
              <code>{describePluginServer(server)}</code>
              {server.type !== "sse" && <button type="button" className="btn-secondary"
                disabled={!enabled || busy || api.demo}
                onClick={() => onChange(() => api.server(id, digest, server.name, online ? "disconnect" : "connect"))}>
                {online ? <Unplug size={14} /> : <Plug size={14} />}
                {online ? (ru ? "Отключить" : "Disconnect") : (ru ? "Подключить" : "Connect")}
              </button>}
              {status?.error && <p className="plugin-error">{status.error}</p>}
              {online && <ToolConsole status={status} server={server.name} api={api} t={t} language={language} preview={preview} />}
            </article>;
          })}
        </section>}
        {bundle.files.length > 0 && <PluginFiles bundle={bundle} t={t} enabled={enabled} language={language} onUse={onUse} />}
      </div>
    </>
  );
}
