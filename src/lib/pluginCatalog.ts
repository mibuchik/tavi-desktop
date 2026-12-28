import type { AppLanguage } from "./types";
import type { PluginListing } from "./plugins";

const productNames = new Map(Object.entries({
  "github": "GitHub", "gmail": "Gmail", "figma": "Figma", "sharepoint": "SharePoint",
  "monday-com": "monday.com", "clickup": "ClickUp", "circleci": "CircleCI",
  "coderabbit": "CodeRabbit", "openai": "OpenAI", "macos": "macOS", "ios": "iOS",
  "posthog": "PostHog", "nvidia": "NVIDIA", "api": "API", "cli": "CLI", "ngs": "NGS",
  "mcp": "MCP", "sdk": "SDK", "ai": "AI", "crowdstrike": "CrowdStrike",
}));

const categoriesRu = new Map(Object.entries({
  "productivity": "Продуктивность", "communication": "Общение", "creativity": "Творчество",
  "developer tools": "Инструменты разработки", "development": "Разработка", "finance": "Финансы",
  "education & research": "Образование и исследования", "scientific research": "Наука",
  "data & analytics": "Данные и аналитика", "business & operations": "Бизнес", "design": "Дизайн",
  "security": "Безопасность", "database": "Базы данных", "location": "Карты",
  "monitoring": "Мониторинг", "migration": "Миграция", "deployment": "Развёртывание",
  "automation": "Автоматизация", "learning": "Обучение", "testing": "Тестирование", "math": "Математика",
}));

function title(value: string) {
  return productNames.get(value) ?? value.split(/[-_]+/).map((part) =>
    productNames.get(part) ?? part.charAt(0).toUpperCase() + part.slice(1)).join(" ");
}

export function pluginTitle(entry: PluginListing): string {
  return entry.displayName && entry.displayName !== entry.name ? entry.displayName : title(entry.name);
}

export function pluginCategory(category: string, language: AppLanguage): string {
  if (!category) return language === "ru" ? "Другие" : "Other";
  return language === "ru" ? categoriesRu.get(category.toLowerCase()) ?? title(category) : title(category);
}

export function searchPlugins(entries: PluginListing[], query: string, category: string, language: AppLanguage) {
  const words = query.toLowerCase().trim().split(/\s+/);
  return entries.filter((item) => {
    if (category && category !== item.category) return false;
    const text = [item.id, pluginTitle(item), item.author, item.description, item.category, pluginCategory(item.category, language)]
      .join(" ").toLowerCase();
    return words.every((word) => text.includes(word));
  });
}

const messages: [string, string][] = [
  ["Approval declined", "Действие отменено."],
  ["Preview expired", "Снова откройте пакет для проверки."],
  ["The package name differs", "Название пакета отличается от указанного в каталоге. Проверьте источник."],
  ["This catalog entry points", "Пакет из стороннего репозитория. Проверьте автора и версию."],
  ["No compatible MCP", "В пакете нет совместимых компонентов. Откройте его в исходном приложении."],
  ["Bundled scripts", "Скрипты исключены. Для некоторых задач потребуется дополнительная настройка."],
  ["Files with unsupported", "Файлы с неподдерживаемыми именами или форматами пропущены."],
  ["Some supporting", "Часть документации не поместилась. Полная версия доступна в исходном пакете."],
  ["A component with incomplete", "Пропущен файл с незавершённым заголовком Markdown."],
  ["Vendor-specific permissions", "Права, хуки и настройки модели из Markdown игнорируются."],
  ["Inline shell", "Встроенные shell-команды показаны как текст и не выполняются."],
  ["A file contained", "Пропущен пустой файл или файл с управляющими символами либо возможными секретами."],
  ["A declared skills", "В пакете нет заявленной папки навыков."],
  ["Nested skill names", "В имена вложенных навыков добавлены родительские папки, чтобы отличать совпадающие названия."],
  ["A declared Markdown", "Компонент Markdown отсутствует или не поддерживается."],
  ["A declared configuration", "В пакете нет заявленного файла настроек."],
  ["External bundles", "Внешние модули пропущены. Можно импортировать папку с настройками MCP в JSON."],
  ["Stdio launches", "Stdio запускает локальный процесс. Перед подключением проверьте команду и аргументы."],
  ["A package runner", "При подключении могут скачиваться и запускаться дополнительные пакеты. Их версии могут меняться."],
  ["Only the public MCP", "Импортирован только адрес сервера. Заголовки и данные авторизации исключены."],
  ["This MCP server requires", "Серверу нужен устаревший транспорт SSE. В Desktop он недоступен."],
  ["An MCP server with", "Пропущен сервер MCP с неподдерживаемым именем."],
  ["An unsupported registered", "Пропущено неподдерживаемое подключение приложения."],
  ["ChatGPT app mappings", "Приложения ChatGPT указаны для справки. Доступ к аккаунту остаётся в ChatGPT."],
  ["Lifecycle hooks", "Хуки жизненного цикла отключены."],
  ["Language servers", "Языковые серверы требуют отдельной настройки LSP."],
  ["Vendor-specific workflows", "Фирменные сценарии, стили, мониторы и экспериментальные настройки исключены."],
  ["Check the original plugin", "Настройки и зависимости исходного пакета нужно установить отдельно."],
  ["Choose the plugin folder", "Выберите папку с plugin.json, .codex-plugin/plugin.json или .claude-plugin/plugin.json."],
  ["This source requires", "Способ установки не поддерживается. Вы можете импортировать проверенную папку плагина."],
  ["Installation is disabled", "Установка отключена в исходном каталоге."],
  ["Cannot reach", "Нет доступа к GitHub. Проверьте сеть или откройте локальную папку."],
  ["GitHub access", "GitHub ограничил доступ. Попробуйте позже или откройте локальную папку."],
  ["Expected JSON", "Нужен объект JSON, например {}."],
  ["MCP authorization required", "Сервер требует авторизации. Desktop подключается только к открытым адресам MCP."],
  ["MCP server must resolve", "Для подключения MCP нужен общедоступный IP-адрес."],
  ["MCP server disconnected", "Сервер MCP отключился. Подключите его заново."],
  ["MCP tool unavailable", "Инструмент недоступен. Проверьте подключение MCP."],
  ["The catalog changed", "Каталог изменился. Обновите список и ещё раз проверьте пакет."],
];

export function pluginNotice(error: unknown, language: AppLanguage): string {
  const raw = error instanceof Error ? error.message : String(error);
  const text = raw.replace(/^Error invoking remote method '[^']+': (?:Error: )?/, "").slice(0, 600);
  if (language === "en") return text;
  if (text.startsWith("GitHub request limit reached.")) {
    const reset = /\d{2}:\d{2}:\d{2} UTC/.exec(text);
    return `GitHub ограничил запросы. Повторите ${reset ? "после " + reset[0] : "позже"} или откройте папку плагина.`;
  }
  const server = /^Skipped MCP server ([A-Za-z0-9_-]+)\./.exec(text);
  if (server) return `Сервер ${server[1]} пропущен. Нужен открытый адрес HTTPS или отдельный процесс stdio без скриптов, путей и секретов.`;
  return messages.find(([prefix]) => text.startsWith(prefix))?.[1] ?? text;
}
