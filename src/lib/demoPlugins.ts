import type { DesktopPlugin, PluginBridge, PluginBundle, PluginListing, PluginPreview, PluginVendor } from "./plugins";

/** In-memory examples for the browser preview. No network, disk, accounts or tool execution. */
export function demoPlugins(english: boolean): PluginBridge {
  const demo = english ? "Demo" : "Демо";
  const fixtures: Array<[PluginVendor, string, string, string?]> = [
    ["openai", "linear", "Productivity", english ? "Turn a bug report into an issue with steps to reproduce." : "Составить задачу по отчёту об ошибке и описать шаги воспроизведения."],
    ["openai", "atlassian-rovo", "Productivity", english ? "Connect Jira issues with decisions in Confluence." : "Связать задачи Jira с решениями из Confluence."],
    ["openai", "google-calendar", "Productivity", english ? "Plan the day around meetings and focus time." : "Составить расписание с учётом встреч и времени на работу."],
    ["openai", "sharepoint", "Productivity", english ? "Find the key updates across team documents." : "Найти главные изменения в документах команды."],
    ["openai", "outlook-calendar", "Productivity", english ? "Compare schedules to suggest a meeting time." : "Сравнить расписания и подобрать время встречи."],
    ["openai", "google-drive", "Productivity", english ? "Collect project notes and summarize open questions." : "Собрать заметки проекта и выделить открытые вопросы."],
    ["openai", "notion", "Productivity", english ? "Turn scattered notes into a project brief." : "Превратить разрозненные заметки в описание проекта."],
    ["openai", "gmail", "Communication", english ? "Summarize an email thread and draft a reply." : "Подвести итог переписки и подготовить ответ."],
    ["openai", "slack", "Communication", english ? "Pull decisions and next steps out of a long discussion." : "Выделить решения и дальнейшие шаги из длинного обсуждения."],
    ["openai", "canva", "Creativity", english ? "Lay out a presentation from a product outline." : "Собрать презентацию по описанию продукта."],
    ["openai", "figma", "Creativity", english ? "Compare a design with its implementation." : "Сравнить макет с готовым интерфейсом."],
    ["openai", "remotion", "Creativity", english ? "Build a video scene with React components." : "Собрать видеосцену из компонентов React."],
    ["openai", "vercel", "Developer Tools", english ? "Trace a deployment error through its build log." : "Разобраться в ошибке развёртывания по журналу сборки."],
    ["openai", "github", "Developer Tools", english ? "Review the changes in a pull request." : "Проверить изменения в пул-реквесте."],
    ["openai", "cloudflare", "Developer Tools", english ? "Plan a deployment to Cloudflare Workers." : "Подготовить план запуска приложения в Cloudflare Workers."],
    ["openai", "zotero", "Education & Research", english ? "Organize sources and format a bibliography." : "Разобрать источники и оформить библиографию."],
    ["claude", "commit-commands", "development", english ? "Prepare a clear commit message from a change summary." : "Составить сообщение коммита по описанию изменений."],
    ["claude", "feature-dev", "development", english ? "Break an implementation task into steps for review." : "Разбить реализацию функции на этапы и подготовить план проверки."],
    ["claude", "playwright", "testing", english ? "Inspect a local browser testing server." : "Проверить настройки локального сервера тестирования браузера."],
    ["claude", "context7", "development", english ? "Review a remote documentation server." : "Просмотреть параметры сервера документации."],
    ["claude", "code-review", "development", english ? "Review changes before submitting them." : "Проверить изменения перед отправкой."],
    ["claude", "frontend-design", "design", english ? "Plan a responsive interface." : "Спроектировать адаптивный интерфейс."],
  ];
  const catalog: PluginListing[] = fixtures.map(([vendor, name, category, description]) => ({
    id: vendor + "-" + name, name, displayName: name, vendor, category, description: description || "",
    author: demo, source: demo, version: "", revision: "demo",
  }));
  const records = new Map<string, DesktopPlugin>();
  function preview(id: string): PluginPreview {
    const item = catalog.find((row) => row.id === id);
    if (!item) throw new Error("Unknown demo plugin");
    const isServer = id === "claude-playwright" || id === "claude-context7";
    const commands = item.vendor === "claude" && !isServer ? [item.name === "commit-commands" ? "commit" : "plan"] : [];
    const skills = item.vendor === "openai" ? [item.name] : [];
    const agents = item.name === "feature-dev" ? ["reviewer"] : [];
    const content = `# ${demo}\n\n${item.description}\n\n$ARGUMENTS`;
    const bundle: PluginBundle = {
      ...item, commands, skills, agents, digest: "demo",
      apps: item.vendor === "openai" ? [item.name] : [],
      servers: !isServer ? [] : id === "claude-playwright"
        ? [{ type: "stdio", name: "playwright", command: "npx", args: ["-y", "@playwright/mcp@latest"] }]
        : [{ type: "http", name: "context7", url: "https://example.com/mcp" }],
      warnings: [],
      files: [
        ...commands.map((name) => ({ path: `commands/${name}.md`, content })),
        ...skills.map((name) => ({ path: `skills/${name}/SKILL.md`, content })),
        ...agents.map((name) => ({ path: `agents/${name}.md`, content })),
      ],
    };
    return { bundle, receipt: records.has(id) ? undefined : id, installed: records.get(id), servers: [] };
  }
  return {
    demo: true,
    async browse(vendor) { return catalog.filter((item) => item.vendor === vendor); },
    async installed() { return [...records.values()]; },
    async preview(id) { return preview(id); },
    async pickFolder() { return null; },
    async install(id) {
      const { bundle } = preview(id);
      records.set(id, { ...bundle, enabled: false, serverCount: bundle.servers.length });
      return preview(id);
    },
    async change(id, _digest, action) {
      const record = records.get(id);
      if (action === "remove") { records.delete(id); return null; }
      if (record) records.set(id, { ...record, enabled: action === "enable" });
      return preview(id);
    },
    async server() { throw new Error("Desktop only"); },
    async call() { throw new Error("Desktop only"); },
  };
}
