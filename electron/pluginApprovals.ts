import { describePluginServer, type PluginBundle, type PluginServer, type PluginTarget } from "../src/lib/plugins";
import type { AppLanguage } from "../src/lib/types";

type PluginApproval = { bundle: PluginBundle } & (
  | { action: "install"; previous?: PluginBundle }
  | { action: "enable" | "remove" }
  | { action: "connect"; server: PluginServer }
  | { action: "call"; server: PluginServer; tool: string; input: string }
  | { action: "prompt"; command: string; target: PluginTarget; model: string; workspace?: string }
);
export type ApprovePlugin = (request: PluginApproval) => Promise<void>;

// Native dialogs must show literal values. Do not allow file names or arguments to move the
// cursor, switch text direction or insert misleading rows in the approval text.
export function visibleValue(value: string): string {
  return value.replace(/[\u0000-\u001f\u007f-\u009f\u061c\u200b-\u200f\u2028-\u202e\u2060-\u206f\ufeff]/g,
    (char) => "\\u" + char.charCodeAt(0).toString(16).padStart(4, "0"));
}

export function pluginApproval(request: PluginApproval, language: AppLanguage) {
  const ru = language === "ru";
  const { bundle } = request;
  const identity = [bundle.id, visibleValue(bundle.source), `SHA-256  ${bundle.digest}`];
  const message = (action: string, lines: string[]) => ({
    action,
    detail: [...identity, "", ...lines].join("\n"),
    buttons: ru ? ["Отмена", "Разрешить"] : ["Cancel", "Allow"],
  });

  switch (request.action) {
    case "install":
      return message(request.previous
        ? (ru ? "Заменить установленную версию?" : "Replace the installed version?")
        : (ru ? "Установить этот плагин?" : "Install this plugin?"), [
        ...(request.previous ? [
          ru ? "Будет удалена версия из" : "This replaces the snapshot from",
          visibleValue(request.previous.source), `SHA-256  ${request.previous.digest}`, "",
        ] : []),
        ru ? "Tavi сохранит проверенный набор файлов локально. Плагин останется выключенным."
          : "Tavi will save the reviewed snapshot locally. The plugin will stay disabled.",
      ]);
    case "remove":
      return message(ru ? "Удалить плагин из Tavi Desktop?" : "Remove this plugin from Tavi Desktop?", [
        ru ? "Подключения закроются. Исходная папка останется на месте."
          : "Connections will close. Original files will be left in place.",
      ]);
    case "enable":
      return message(ru ? "Включить плагин?" : "Enable this plugin?", [
        `${ru ? "Команды" : "Commands"}  ${bundle.commands.length}   ·   ${ru ? "Агенты" : "Agents"}  ${bundle.agents.length}   ·   ${ru ? "Навыки" : "Skills"}  ${bundle.skills.length}`,
        ru ? "Каждая подстановка текста требует подтверждения. Серверы MCP подключаются отдельно."
          : "Each prompt expansion requires approval. MCP servers connect separately.",
      ]);
    case "prompt":
      return message(ru ? "Добавить текст плагина к этому запросу?" : "Include plugin text in this request?", [
        request.command, `${request.target === "code" ? "Code" : "Chat"} · ${visibleValue(request.model)}`,
        ...(request.workspace ? [visibleValue(request.workspace)] : []), "",
        ru ? "Инструкции из пакета будут переданы выбранной модели. Проверьте, что доверяете источнику."
          : "The selected model will receive instructions from this package. Only proceed if you trust its source.",
        ...(request.target === "code" ? [ru ? "Агент сможет действовать с текущими правами проекта."
          : "The agent can act with the current workspace permissions."] : []),
      ]);
    case "connect":
    case "call": {
      const { server } = request;
      const address = [`${server.name} · ${server.type}`, visibleValue(describePluginServer(server)), ""];
      if (request.action === "call") {
        return message(ru ? "Вызвать инструмент MCP?" : "Call this MCP tool?", [
          ...address, visibleValue(request.tool), visibleValue(request.input), "",
          ru ? "Сервер получит эти аргументы и сможет выполнить действие. Не отправляйте секреты."
            : "The server receives these arguments and may perform an action. Do not send secrets.",
        ]);
      }
      if (server.type === "stdio") {
        return message(ru ? "Запустить процесс MCP?" : "Launch this MCP process?", [
          ...address,
          ru ? "Процесс работает с вашими правами. Он может загрузить и запустить сторонний код, читать и изменять файлы, обращаться к сети."
            : "This process runs with your user permissions. It can download and execute third-party code, read and modify files, and access the network.",
        ]);
      }
      return message(ru ? "Подключиться к серверу MCP?" : "Connect to this MCP server?", [
        ...address,
        ru ? "Tavi запросит список инструментов по HTTPS. Вызовы требуют отдельного подтверждения."
          : "Tavi will request a list of tools via HTTPS. Tool calls require separate approval.",
      ]);
    }
  }
}
