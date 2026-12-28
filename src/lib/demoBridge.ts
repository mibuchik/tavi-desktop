import { defaultCodeModelSpec, validatedChatModel } from "./modelSelection";
import { OFFICIAL_TAVI_MODELS } from "./modelCatalog";
import { demoPlugins } from "./demoPlugins";
import { removeArtifactFromMessageContent } from "./artifacts";
import { maskApiKey, normalizeBaseUrl, slugifyProviderId } from "./externalProviders";
import type {
  ApiHealth,
  AppSettings,
  ChatMessage,
  ChatThread,
  CodeFileNode,
  CodeGitState,
  CodeRunEvent,
  CodeSession,
  CompareStreamEvent,
  ExternalApiProvider,
  McpServerStatus,
  Project,
  ShellTaskEvent,
  SideQuestionRecord,
  SkillEntry,
  StoreMarketplaceManifest,
  StreamEvent,
  WorkspaceArtifactEntry,
  TaviDesktopBridge,
} from "./types";

const DEMO_HTML_ARTIFACT = `<!doctype html>
<html lang="en">
<head>
<style>
  body {
    font-family: "Inter", "Geist", system-ui, sans-serif;
    background: light-dark(#fbf2e6, #191716);
    color: light-dark(#332528, #f5ede6);
    margin: 0;
    padding: 28px;
  }
  .card {
    background: light-dark(#fff9f1, #24211f);
    border: 1px solid light-dark(rgba(31,30,27,0.10), rgba(255,250,238,0.09));
    border-radius: 16px;
    padding: 24px;
    max-width: 540px;
    margin: 0 auto;
  }
  .eyebrow {
    color: light-dark(#ad3c20, #ffa17f);
    font-size: 11px;
    letter-spacing: .1em;
    text-transform: uppercase;
    font-weight: 600;
  }
  h1 { margin: 8px 0 4px; font-size: 19px; font-weight: 560; letter-spacing: -0.02em; }
  p { margin: 0 0 20px; color: light-dark(#5c4741, #d4c2b5); font-size: 13.5px; }
  .grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 10px; margin-bottom: 18px; }
  .metric {
    background: light-dark(#fbf2e6, #191716);
    border: 1px solid light-dark(rgba(31,30,27,0.08), rgba(255,250,238,0.06));
    border-radius: 12px;
    padding: 13px;
  }
  .label { font-size: 11.5px; color: light-dark(#71605a, #b4a297); }
  .val { font-size: 20px; font-weight: 560; margin-top: 4px; font-variant-numeric: tabular-nums; }
  .val.accent { color: light-dark(#ad3c20, #ffa17f); }
  .bar-wrap { height: 6px; background: light-dark(#f2e5d6, #34322e); border-radius: 99px; overflow: hidden; margin-top: 10px; }
  .bar { height: 100%; width: 78%; background: light-dark(#ad3c20, #ffa17f); transition: width .25s ease; }
  .burst { display: none; }
  .card:has(:checked) .bar { width: 91%; }
  .card:has(:checked) .burst { display: inline; }
  .card:has(:checked) .base { display: none; }
  .card label {
    display: inline-flex;
    gap: 6px;
    align-items: center;
    background: light-dark(#ad3c20, #ffa17f);
    color: light-dark(#fff9f1, #291811);
    border: 0;
    border-radius: 9px;
    padding: 8px 14px;
    font-weight: 560;
    font-size: 12.5px;
    cursor: pointer;
  }
  @media (max-width: 488px) {
    body { padding: 15px; }
    .card { padding: 16px; }
    .metric { padding: 9px; }
    .val { font-size: 16px; }
    .label { font-size: 10px; }
  }
</style>
</head>
<body>
  <div class="card">
    <div class="eyebrow">Tavi Local Telemetry</div>
    <h1>Single-GPU Inference Queue</h1>
    <p>Sandboxed interactive HTML artifact running with zero parent DOM access.</p>
    <div class="grid">
      <div class="metric"><div class="label">Active Model</div><div class="val accent" style="font-size:15px">Fimno 1</div></div>
      <div class="metric"><div class="label">Throughput</div><div class="val" id="tps"><span class="base">64.2</span><span class="burst">71.8</span> t/s</div></div>
      <div class="metric"><div class="label">Context</div><div class="val">64K</div></div>
    </div>
    <div class="bar-wrap"><div class="bar" id="bar"></div></div>
    <div style="margin-top:16px;display:flex;justify-content:space-between;align-items:center">
      <span style="font-size:12px;color:light-dark(#71605a,#b4a297)">TurboQuant KV · Q5_K_M</span>
      <label><input type="checkbox">Simulate burst</label>
    </div>
  </div>
</body>
</html>`;

export function createBrowserDemoBridge(): TaviDesktopBridge {
  const now = Date.now();
  const urlTheme =
    typeof window !== "undefined" ? new URLSearchParams(window.location.search).get("theme") : null;
  let settings: AppSettings = {
    apiUrl: "http://127.0.0.1:8787",
    keyPath: "~/.config/tavi-api/personal.key",
    defaultModel: "xallmi-lem",
    defaultEffort: "high",
    megaThink: false,
    workspaceDir: "~/projects/tavi-desktop",
    recentWorkspaces: ["~/projects/tavi-desktop", "~/projects/tavi-api", "~/projects/aperfold-ai"],
    theme: urlTheme === "warm-paper" || urlTheme === "linear-graphite" || urlTheme === "system" ? urlTheme : "warm-charcoal",
    reduceMotion: false,
    language: new URLSearchParams(window.location.search).get("lang") === "en" ? "en" : "ru",
    skillsRegistryRepo: "mibuchik/tavi-skills",
    skillsRegistryBranch: "main",
    externalProviders: [
      {
        id: "ext_openrouter",
        name: "OpenRouter",
        protocol: "openai-compatible",
        baseUrl: "https://openrouter.ai/api/v1",
        models: ["openai/gpt-4.1", "google/gemini-2.5-pro", "deepseek/deepseek-r1"],
        enabled: true,
        hasKey: true,
        keyHint: "sk-o…9f2a",
        createdAt: now - 86_400_000,
        updatedAt: now - 3600_000,
      },
    ],
  };

  let projects: Project[] = [
    {
      id: "prj_demo_1",
      name: "Tavi Runtime",
      description: "System prompt & design notes for local inference gateway and desktop client.",
      systemPrompt:
        "Act as a principal systems engineer. Keep outputs concise, verify edge cases, and emit interactive previews using <tavi-artifact> when helpful.",
      files: [
        {
          id: "pf_1",
          name: "gateway-spec.md",
          content: "# Tavi API Gateway\nExposes /v1/messages, /v1/chat/completions, and /v1/responses on 127.0.0.1:8787.",
          size: 108,
          addedAt: now - 3600_000,
        },
        {
          id: "pf_2",
          name: "effort-tiers.json",
          content: '{"levels":["ultra_low","low","advanced","high","mega","ultra","over_ultra"]}',
          size: 78,
          addedAt: now - 1800_000,
        },
      ],
      createdAt: now - 7200_000,
      updatedAt: now - 1800_000,
    },
  ];

  let threads: ChatThread[] = [
    {
      id: "thr_demo_1",
      title: settings.language === "en" ? "GPU telemetry" : "Мониторинг GPU",
      projectId: "prj_demo_1",
      model: "xallmi-lem",
      effort: "high",
      megaThink: false,
      createdAt: now - 600_000,
      updatedAt: now - 60_000,
      messages: [
        {
          id: "msg_u1",
          role: "user",
          content: "Check local gateway status via MCP and render a live telemetry preview card as an interactive artifact.",
          createdAt: now - 300_000,
        },
        {
          id: "msg_a1",
          role: "assistant",
          model: "xallmi-lem",
          effort: "high",
          thinking:
            "1. Query local gateway status via the registered stdio MCP tool.\n2. Confirm single-GPU queue lease and 64K TurboQuant context.\n3. Emit a self-contained HTML artifact using the Tavi theme palette so it renders cleanly inside the isolated sandbox iframe.",
          thinkingMs: 1420,
          toolCalls: [
            {
              id: "toolu_demo_1",
              serverName: "tavi-local",
              toolName: "gateway_status",
              input: { endpoint: "http://127.0.0.1:8787/v1/status" },
              output: '{"gateway":"ok","upstream":"tavi-turbo","active_model":"Fimno 1","ctx":65536}',
              status: "done",
            },
          ],
          content:
            "Verified the local **Tavi API** gateway on `127.0.0.1:8787` — **Fimno 1** is healthy with a 64K TurboQuant context window.\n\nI built an isolated interactive preview card in the Artifacts pane on the right. Click **Simulate Burst** inside the sandbox to test state updates.\n\n" +
            `<tavi-artifact identifier="gpu-telemetry" type="html" title="Single-GPU Queue Telemetry">${DEMO_HTML_ARTIFACT}</tavi-artifact>`,
          createdAt: now - 290_000,
        },
      ],
    },
    {
      id: "thr_demo_2",
      title: "New chat",
      projectId: null,
      model: "xallbi-ion",
      effort: "mega",
      megaThink: true,
      createdAt: now - 86_400_000,
      updatedAt: now - 86_400_000,
      messages: [],
    },
  ];

  const english = settings.language === "en";
  if (new URLSearchParams(window.location.search).get("mapDemo") === "1") {
    // A self-contained example of two generations of branches for the browser demo.
    const sample = (id: string, title: string, turns: [string, string][], parent?: ChatThread, count = 0): ChatThread => {
      const prefix = parent?.messages.slice(0, 2 * count) ?? [];
      const createdAt = (prefix.at(-1)?.createdAt ?? now - 720_000) + 10_000;
      const messages = [
        ...prefix,
        ...turns.flatMap(([question, answer], i) => [
          { role: "user" as const, content: question, createdAt: createdAt + i * 60_000 },
          { role: "assistant" as const, content: answer, createdAt: createdAt + i * 60_000 + 5000 },
        ]),
      ].map((m, i) => ({ ...m, id: id + "_" + i }));
      return {
        ...threads[0], id, title, messages, createdAt, updatedAt: messages.at(-1)!.createdAt,
        forkedFromThreadId: parent?.id, forkedFromMessageId: prefix.at(-1)?.id,
      };
    };
    const main = sample("studio", english ? "Field recorder" : "Полевой рекордер", english ? [
      ["Build a field recorder", "Start with a record button, a level meter and a list of recent sessions."],
      ["Show the input level", "Use two meters with peak markers for a quick check."],
      ["Connect a microphone", "Request access when the user presses Record for the first time."],
      ["Record offline", "Save chunks in IndexedDB and assemble the file at the end of each recording."],
      ["Export to WAV", "Include sample rate, bit depth and channel count in the header."],
    ] : [
      ["Соберём полевой рекордер", "Начнём с одной кнопки записи, индикатора уровня и списка последних сессий."],
      ["Как показать громкость?", "Для быстрого взгляда подойдут две шкалы с отметкой пикового уровня."],
      ["Подключим микрофон", "Запрошу доступ при первом нажатии на запись."],
      ["Запись без сети", "Сохраним фрагменты в IndexedDB и соберём файл в конце сессии."],
      ["Экспорт в WAV", "В заголовок запишем частоту, разрядность и число каналов."],
    ]);
    const wave = sample("wave", english ? "Live waveform" : "Живая волна", english ? [
      ["Draw the waveform", "Each column shows the amplitude of the last 20 ms."],
      ["Add markers", "Each marker stores its position in the recording and a short label."],
      ["Find a marker", "Type part of its name and select the result to seek to that position."],
    ] : [
      ["Нарисуй волну звука", "Каждый столбик показывает амплитуду за последние 20 мс."],
      ["Добавь метки", "Метка хранит время от начала записи и короткую подпись."],
      ["Как искать по меткам?", "Введи фрагмент названия. Выбор результата вернёт плеер к началу фрагмента."],
    ], main, 2);
    const spectrum = sample("spectrum", english ? "Sound in color" : "Цвет звука", english ? [
      ["What about a spectrum?", "Use 48 bands with low frequencies on the left and high frequencies on the right."],
      ["Highlight speech", "Highlight the band from 300 Hz to 3.4 kHz.\n\nWhen there is sound in this range, a thin violet line rises above the spectrum. Peaks stay visible for another half second."],
    ] : [
      ["А если показать спектр?", "Разобьём звук на 48 полос. Низкие частоты займут левую часть экрана, высокие — правую."],
      ["Покажи голос цветом", "Для голоса выделим диапазон от 300 Гц до 3,4 кГц.\n\nКогда в нём появится звук, тонкая лиловая линия поднимется над остальным спектром. Пиковые значения останутся видны ещё полсекунды."],
    ], wave, 3);
    threads = [spectrum, wave, main, ...threads];
  }

  let mcpServers: McpServerStatus[] = [
    {
      name: "filesystem",
      command: "npx",
      args: ["-y", "@modelcontextprotocol/server-filesystem", "~/projects"],
      disabled: false,
      connected: true,
      tools: [
        {
          serverName: "filesystem",
          name: "read_file",
          fullName: "mcp__filesystem__read_file",
          description: "Read a UTF-8 file from an allowed local workspace directory.",
          inputSchema: { type: "object", properties: { path: { type: "string" } } },
        },
        {
          serverName: "filesystem",
          name: "search_files",
          fullName: "mcp__filesystem__search_files",
          description: "Search filenames matching a glob pattern.",
          inputSchema: { type: "object", properties: { pattern: { type: "string" } } },
        },
      ],
    },
  ];

  const compareListeners = new Set<(event: CompareStreamEvent) => void>();
  const compareTimers = new Map<string, number[]>();
  const streamListeners = new Set<(ev: StreamEvent) => void>();
  const codeListeners = new Set<(ev: CodeRunEvent) => void>();
  const shellListeners = new Set<(ev: ShellTaskEvent) => void>();

  let sideQuestions: SideQuestionRecord[] = [
    {
      id: "sq_demo_1",
      workspaceDir: "~/projects/tavi-desktop",
      title: english ? "Code generation and SSE streaming" : "Проверка генерации кода и streaming SSE",
      prompt: english ? "How should we release the GPU slot if the SSE connection is interrupted?" : "Как гарантировать, что AbortController освободит GPU-слот при обрыве SSE?",
      thinking: "Check finally block in apiClient.ts and SingleGPUQueue lease release on CancelledError.",
      answer: english ? "In `electron/apiClient.ts`, the cleanup runs in `finally`. The API also releases the `SingleGPUQueue` lease when the connection closes." : "В `electron/apiClient.ts` `AbortController` удаляется в `finally`, а на стороне Tavi API FastAPI генератор освобождает семафор `SingleGPUQueue` внутри `finally` при `asyncio.CancelledError`.",
      model: "xallmi-lem",
      status: "done",
      createdAt: now - 420_000,
    },
    {
      id: "sq_demo_2",
      workspaceDir: "~/projects/tavi-desktop",
      title: "Model Identification And Capabilities",
      prompt: english ? "Which effort levels does the Tavi API support?" : "Какие уровни Effort поддерживает Tavi API?",
      answer: english ? "The seven levels are `ultra_low`, `low`, `advanced`, `high`, `mega`, `ultra` and `over_ultra`. `mega_think` is a separate flag." : "Поддерживаются 7 уровней: `ultra_low`, `low`, `advanced`, `high`, `mega`, `ultra`, `over_ultra` + флаг `mega_think`.",
      model: "xallmi-lem",
      status: "done",
      createdAt: now - 900_000,
    },
    {
      id: "sq_demo_3",
      workspaceDir: "~/projects/tavi-desktop",
      title: english ? "Isolating artifact previews" : "Изоляция blob iframe для Артефактов",
      prompt: english ? "Why keep allow-same-origin separate from allow-scripts?" : "Почему нельзя добавлять allow-same-origin к allow-scripts?",
      answer: english ? "For same-origin content, combining both can let an embedded document remove its sandbox." : "Комбинация `allow-scripts allow-same-origin` позволяет коду внутри iframe снять свой же атрибут `sandbox` и получить доступ к родительскому DOM.",
      model: "xallmi-lem",
      status: "done",
      createdAt: now - 1600_000,
    },
  ];

  let workspaceArtifacts: WorkspaceArtifactEntry[] = [
    {
      id: "note_demo_1",
      title: "Tavi Code Overview Panel Plan",
      relPath: "notes/Tavi Code Overview Panel Plan.md",
      source: "note",
      updatedAt: now - 120_000,
      content: "# Overview Panel\n\n- Review (per-file Git & Snapshot Diff)\n- Files (searchable tree + line numbers)\n- Terminal (live bash runner)\n- Side Questions & Subagents",
    },
    {
      id: "note_demo_2",
      title: "Tavi Animations Plan",
      relPath: "notes/Tavi Animations Plan.md",
      source: "note",
      updatedAt: now - 5400_000,
      content: "# Expressive Spring Motion\n\nUses `@starting-style`, `transition-behavior: allow-discrete`, `overlay`, and inline `linear()` springs.",
    },
  ];

  let demoInstalledSkills: SkillEntry[] = [
    {
      id: "clean-code-engineer",
      name: "clean-code-engineer",
      description: "Стандарты чистого и надёжного production-кода с самопроверкой и защитой от ошибок.",
      source: "global",
      filePath: "~/.agents/skills/clean-code-engineer/SKILL.md",
      installedVersion: "1.0.0",
      installedRepo: "mibuchik/tavi-skills",
    },
    {
      id: "diagnosing-bugs",
      name: "diagnosing-bugs",
      description: "Систематическая диагностика сложных багов и регрессий производительности.",
      source: "global",
      filePath: "~/.agents/skills/diagnosing-bugs/SKILL.md",
      installedVersion: "1.0.0",
      installedRepo: "mibuchik/tavi-skills",
    },
    {
      id: "dispatching-parallel-agents",
      name: "dispatching-parallel-agents",
      description: "Распределение независимых подзадач по параллельным субагентам без конфликтов.",
      source: "global",
      filePath: "~/.agents/skills/dispatching-parallel-agents/SKILL.md",
      installedVersion: "1.0.0",
      installedRepo: "mibuchik/tavi-skills",
    },
    {
      id: "ui-ux-pro-max",
      name: "ui-ux-pro-max",
      description: "Дизайн-системы, типографика, палитры, доступность и микро-анимации интерфейсов.",
      source: "global",
      filePath: "~/.agents/skills/ui-ux-pro-max/SKILL.md",
      installedVersion: "1.0.0",
      installedRepo: "mibuchik/tavi-skills",
    },
  ];

  const demoStoreManifest: StoreMarketplaceManifest = {
    schemaVersion: 1,
    name: "Tavi Skills Marketplace",
    repo: "mibuchik/tavi-skills",
    branch: "main",
    updatedAt: new Date(now).toISOString(),
    categories: [
      { id: "engineering", name: { ru: "Инженерия и Архитектура", en: "Engineering & Architecture" }, description: { ru: "Чистый код, проектирование модулей, ревью, API и архитектурные решения", en: "Clean code, modules, review, and API design" }, icon: "layers" },
      { id: "debugging-qa", name: { ru: "Отладка, Тесты и Качество", en: "Debugging, QA & Testing" }, description: { ru: "Поиск первопричин, TDD, профилирование, нагрузочное и E2E-тестирование", en: "Root-cause debugging, TDD, and profiling" }, icon: "bug" },
      { id: "frontend-ui", name: { ru: "Frontend и UI/UX", en: "Frontend & UI/UX" }, description: { ru: "React 19, TypeScript, CSS, дизайн-системы, доступность и десктопные интерфейсы", en: "React 19, TypeScript, CSS, a11y, and desktop UI" }, icon: "palette" },
      { id: "backend-db", name: { ru: "Backend, API и Базы данных", en: "Backend, APIs & Databases" }, description: { ru: "FastAPI, Bun/Node, PostgreSQL, SQLite, Redis, авторизация и real-time сервисы", en: "FastAPI, Bun/Node, PostgreSQL, SQLite, Redis" }, icon: "database" },
      { id: "ai-agents", name: { ru: "AI, LLM и Агенты", en: "AI, LLMs & Agents" }, description: { ru: "Роутинг скиллов, субагенты, RAG, дообучение LoRA/GRPO, GGUF и MCP-серверы", en: "Skill routing, subagents, RAG, LoRA/GRPO, GGUF" }, icon: "cpu" },
      { id: "devops-linux", name: { ru: "Linux, DevOps и Инфраструктура", en: "Linux, DevOps & Infra" }, description: { ru: "Linux-администрирование, Docker, systemd, CI/CD, Git worktree и мониторинг", en: "Linux, Docker, systemd, CI/CD, Git worktree" }, icon: "terminal" },
      { id: "security", name: { ru: "Безопасность и Аудит", en: "Security & Auditing" }, description: { ru: "OWASP-аудит, секреты, CSP/песочницы, криптография и защита инфраструктуры", en: "OWASP, secrets hygiene, sandbox CSP, crypto" }, icon: "shield" },
      { id: "data-systems", name: { ru: "Данные, Python и Системы", en: "Data, Python & Systems" }, description: { ru: "Python, Rust, Go, дата-пайплайны, бенчмарки, парсеры и оптимизация GPU VRAM", en: "Python, Rust, Go, Polars, benchmarks, VRAM" }, icon: "bar-chart" },
      { id: "gamedev-media", name: { ru: "Геймдев, Minecraft и Медиа", en: "GameDev, Minecraft & Media" }, description: { ru: "Плагины Paper/Purpur, Blockbench 3D, WebGL/Three.js, Remotion и FFmpeg", en: "Paper plugins, Blockbench, Three.js, FFmpeg" }, icon: "gamepad" },
      { id: "product-docs-bots", name: { ru: "Продукт, Документация и Боты", en: "Product, Docs & Bots" }, description: { ru: "Техдокументация, Telegram/Discord-боты, i18n, спецификации и редактура текстов", en: "Docs, Telegram/Discord bots, i18n, PRDs" }, icon: "book-open" },
    ],
    skills: [
      {
        id: "skill-router",
        name: "skill-router",
        description: "Главный рекомендованный диспетчер навыков Tavi. При каждом запросе анализирует задачу, подключает подходящие скиллы по 10 темам и проводит планирование перед правками.",
        category: "ai-agents",
        tags: ["router", "recommended", "workflow", "planning"],
        version: "1.0.0",
        featured: true,
        path: "skills/skill-router",
        totalBytes: 6394,
        files: [{ path: "SKILL.md", sha256: "demo", bytes: 6394 }],
      },
      {
        id: "clean-code-engineer",
        name: "clean-code-engineer",
        description: "Стандарты написания чистого, надёжного и готового к продакшену кода с самопроверкой и защитой от ошибок.",
        category: "engineering",
        tags: ["clean-code", "architecture", "quality"],
        version: "1.0.0",
        path: "skills/clean-code-engineer",
        totalBytes: 3920,
        files: [{ path: "SKILL.md", sha256: "demo", bytes: 3920 }],
      },
      {
        id: "api-design-rest-graphql",
        name: "api-design-rest-graphql",
        description: "Проектирование предсказуемых REST/OpenAPI и GraphQL контрактов: версионирование, идемпотентность, RFC 9457 ошибки и курсорная пагинация.",
        category: "engineering",
        tags: ["rest", "graphql", "openapi"],
        version: "1.0.0",
        path: "skills/api-design-rest-graphql",
        totalBytes: 2450,
        files: [{ path: "SKILL.md", sha256: "demo", bytes: 2450 }],
      },
      {
        id: "diagnosing-bugs",
        name: "diagnosing-bugs",
        description: "Систематическая диагностика сложных багов и регрессий производительности с воспроизведением и проверкой первопричины.",
        category: "debugging-qa",
        tags: ["debugging", "root-cause", "profiling"],
        version: "1.0.0",
        path: "skills/diagnosing-bugs",
        totalBytes: 18400,
        files: [
          { path: "SKILL.md", sha256: "demo", bytes: 11200 },
          { path: "scripts/hitl-loop.template.sh", sha256: "demo", bytes: 4200 },
          { path: "agents/openai.yaml", sha256: "demo", bytes: 3000 },
        ],
      },
      {
        id: "react-19-patterns",
        name: "react-19-patterns",
        description: "Современные паттерны React 19: чистый поток данных, устранение лишних useEffect, Actions/useTransition и стабильность рендеров.",
        category: "frontend-ui",
        tags: ["react19", "hooks", "state"],
        version: "1.0.0",
        path: "skills/react-19-patterns",
        totalBytes: 2380,
        files: [{ path: "SKILL.md", sha256: "demo", bytes: 2380 }],
      },
      {
        id: "fastapi-production",
        name: "fastapi-production",
        description: "Продакшен-сервисы на FastAPI: Pydantic v2, lifespan-ресурсы, потоковый SSE, таймауты и корректная обработка CancelledError.",
        category: "backend-db",
        tags: ["fastapi", "python", "sse"],
        version: "1.0.0",
        path: "skills/fastapi-production",
        totalBytes: 2510,
        files: [{ path: "SKILL.md", sha256: "demo", bytes: 2510 }],
      },
      {
        id: "rlvr-grpo-posttraining",
        name: "rlvr-grpo-posttraining",
        description: "Пост-обучение с проверяемыми наградами (RLVR, ReST-EM, Dr. GRPO, DAPO): верификаторы, фильтрация по золотым решениям и защита от reward hacking.",
        category: "ai-agents",
        tags: ["rlvr", "grpo", "dapo", "verifier"],
        version: "1.0.0",
        path: "skills/rlvr-grpo-posttraining",
        totalBytes: 2680,
        files: [{ path: "SKILL.md", sha256: "demo", bytes: 2680 }],
      },
      {
        id: "docker-multi-stage",
        name: "docker-multi-stage",
        description: "Сборка компактных и безопасных Docker-образов: multi-stage builds, кэш слоёв BuildKit, non-root пользователь и минимальный runtime.",
        category: "devops-linux",
        tags: ["docker", "multi-stage", "containers"],
        version: "1.0.0",
        path: "skills/docker-multi-stage",
        totalBytes: 2290,
        files: [{ path: "SKILL.md", sha256: "demo", bytes: 2290 }],
      },
      {
        id: "owasp-web-audit",
        name: "owasp-web-audit",
        description: "Структурированный аудит веб-приложений и API по OWASP Top 10 / ASVS: контроль доступа, SSRF, инъекции и небезопасные дефолты.",
        category: "security",
        tags: ["owasp", "security", "audit"],
        version: "1.0.0",
        path: "skills/owasp-web-audit",
        totalBytes: 2540,
        files: [{ path: "SKILL.md", sha256: "demo", bytes: 2540 }],
      },
      {
        id: "gpu-vram-optimization",
        name: "gpu-vram-optimization",
        description: "Оптимизация GPU VRAM и пропускной способности: бюджет памяти, BF16, gradient checkpointing, 8-bit AdamW и защита от OOM.",
        category: "data-systems",
        tags: ["gpu", "vram", "cuda", "pytorch"],
        version: "1.0.0",
        path: "skills/gpu-vram-optimization",
        totalBytes: 2640,
        files: [{ path: "SKILL.md", sha256: "demo", bytes: 2640 }],
      },
      {
        id: "minecraft-plugin-dev",
        name: "minecraft-plugin-dev",
        description: "Разработка плагинов Paper / Purpur / Leaf 1.21+ на Java 21: потокобезопасность, асинхронные задачи и защита от просадок TPS.",
        category: "gamedev-media",
        tags: ["minecraft", "paper", "java21"],
        version: "1.0.0",
        path: "skills/minecraft-plugin-dev",
        totalBytes: 4120,
        files: [{ path: "SKILL.md", sha256: "demo", bytes: 4120 }],
      },
      {
        id: "telegram-bot-aiogram",
        name: "telegram-bot-aiogram",
        description: "Продакшен Telegram-боты на aiogram 3: модульные роутеры, FSM-состояния, безопасный HTML-формат и анти-флуд middleware.",
        category: "product-docs-bots",
        tags: ["telegram", "aiogram", "bots"],
        version: "1.0.0",
        path: "skills/telegram-bot-aiogram",
        totalBytes: 2490,
        files: [{ path: "SKILL.md", sha256: "demo", bytes: 2490 }],
      },
    ],
  };

  const demoTree: CodeFileNode[] = [
    {
      name: "electron",
      path: "/demo/electron",
      relPath: "electron",
      isDir: true,
      children: [
        { name: "main.ts", path: "/demo/electron/main.ts", relPath: "electron/main.ts", isDir: false },
        { name: "apiClient.ts", path: "/demo/electron/apiClient.ts", relPath: "electron/apiClient.ts", isDir: false },
        { name: "mcpHost.ts", path: "/demo/electron/mcpHost.ts", relPath: "electron/mcpHost.ts", isDir: false },
      ],
    },
    {
      name: "src",
      path: "/demo/src",
      relPath: "src",
      isDir: true,
      children: [
        { name: "App.tsx", path: "/demo/src/App.tsx", relPath: "src/App.tsx", isDir: false },
        { name: "components", path: "/demo/src/components", relPath: "src/components", isDir: true, children: [
          { name: "ArtifactPane.tsx", path: "/demo/src/components/ArtifactPane.tsx", relPath: "src/components/ArtifactPane.tsx", isDir: false },
        ] },
      ],
    },
    { name: "package.json", path: "/demo/package.json", relPath: "package.json", isDir: false },
  ];

  const apiDiff = `diff --git a/electron/apiClient.ts b/electron/apiClient.ts
@@ -174,6 +174,8 @@
   const body = {
     model,
     effort,
+    mega_think: megaThink,
+    stream: true,
     messages: anthMessages,
   };`;

  const paneDiff = `diff --git a/src/components/ArtifactPane.tsx b/src/components/ArtifactPane.tsx
@@ -34,4 +34,5 @@
-  const url = URL.createObjectURL(new Blob([html], { type: "text/html" }));
+  const url = URL.createObjectURL(
+    new Blob([html], { type: "text/html;charset=utf-8" }),
+  );`;

  const demoGit: CodeGitState = {
    isGitRepo: true,
    branch: "main",
    statusLines: ["M  electron/apiClient.ts", "M  src/components/ArtifactPane.tsx"],
    diff: `${apiDiff}\n${paneDiff}`,
    files: [
      { path: "electron/apiClient.ts", status: "M", added: 2, removed: 0, diff: apiDiff },
      { path: "src/components/ArtifactPane.tsx", status: "M", added: 3, removed: 1, diff: paneDiff },
    ],
    totalAdded: 5,
    totalRemoved: 1,
  };

  let codeSessions: CodeSession[] = [
    {
      id: "code_demo_1",
      title: english ? "Review the diff in electron/apiClient.ts" : "Проверь текущий git diff в electron/apiClient.ts",
      workspaceDir: "~/projects/tavi-desktop",
      cliSessionId: "ses_demo_1",
      modelSpec: "tavi-turbo/xallmi-lem:latest",
      effort: "over_ultra",
      megaThink: true,
      worktree: false,
      runs: [
        {
          id: "demo_run_1",
          checkpointId: "ckpt_demo_01",
          prompt: english ? "Check the diff in electron/apiClient.ts and ArtifactPane.tsx for edge cases." : "Проверь текущий git diff в electron/apiClient.ts и ArtifactPane.tsx на краевые случаи.",
          modelSpec: "tavi-turbo/xallmi-lem:latest",
          effort: "over_ultra",
          megaThink: true,
          continueSession: false,
          worktree: false,
          files: ["electron/apiClient.ts"],
          thinking: [
            english ? "Check stream cancellation and UTF-8 rendering in the artifact pane." : "Сначала проверю streaming headers и корректную очистку AbortController в electron/apiClient.ts, затем проверю UTF-8 charset у Blob в ArtifactPane.tsx.",
          ],
          thinkingMs: 1840,
          tools: [
            {
              id: "demo_tool_1",
              tool: "read",
              title: "read",
              status: "completed",
              input: { path: "electron/apiClient.ts" },
              output: apiDiff,
              durationMs: 42,
            },
            {
              id: "demo_tool_2", tool: "read", status: "completed",
              input: { path: "src/components/ArtifactPane.tsx" }, output: paneDiff, durationMs: 20,
            },
            {
              id: "demo_tool_3", tool: "bash", status: "completed",
              input: { command: "git diff --check" }, output: "Exit code 0", durationMs: 30,
            },
            {
              id: "demo_tool_4", tool: "bash", status: "completed",
              input: { command: "bun run test" }, output: "Test Files  4 passed (4)\n     Tests  10 passed (10)", durationMs: 620,
            },
          ],
          answer:
            english ? "I reviewed **`electron/apiClient.ts`** and **`src/components/ArtifactPane.tsx`**.\n\n- **`apiClient.ts`** forwards `mega_think` and `stream` and releases the connection on cancellation.\n- **`ArtifactPane.tsx`** sets `charset=utf-8` on the preview blob to keep Cyrillic text readable.\n\nAll 10 tests passed." : "Проверил изменения в **`electron/apiClient.ts`** и **`src/components/ArtifactPane.tsx`**:\n\n- **`electron/apiClient.ts`** — флаги `mega_think` и `stream` пробрасываются чисто, `AbortController` корректно освобождает соединение при отмене.\n- **`ArtifactPane.tsx`** — MIME-тип `Blob` содержит `charset=utf-8`, кракозябры в кириллице исключены.\n\nРегрессий не обнаружено, все unit-тесты зелёные.",
          output: "",
          status: "done",
          exitCode: 0,
          startedAt: now - 4200,
          finishedAt: now - 1000,
        },
      ],
      createdAt: now - 3600_000,
      updatedAt: now - 1000,
    },
    {
      id: "code_demo_2",
      title: english ? "Configure TurboQuant for 256K in setup_tavi_turbo.py" : "Настройка 256K TurboQuant в setup_tavi_turbo.py",
      workspaceDir: "~/projects/aperfold-ai",
      cliSessionId: "ses_demo_2",
      modelSpec: "tavi-turbo/xallbi-ion:latest",
      effort: "high",
      megaThink: false,
      worktree: true,
      runs: [],
      createdAt: now - 7200_000,
      updatedAt: now - 5400_000,
    },
  ];

  return {
    plugins: demoPlugins(english),
    async getInitialState() {
      const params = new URLSearchParams(window.location.search);
      const isNoFolder = params.get("noFolderDemo") === "1";
      const isRunDemo = params.get("codeRunDemo") === "1";
      const effectiveSettings = isNoFolder
        ? { ...settings, workspaceDir: "", recentWorkspaces: [] }
        : settings;
      const effectiveCodeSessions = isNoFolder
        ? [
            {
              id: "code_demo_empty",
              title: "New code chat",
              workspaceDir: "",
              modelSpec: "tavi-turbo/xallmi-lem:latest",
              effort: "high" as const,
              megaThink: false,
              worktree: false,
              runs: [],
              createdAt: now,
              updatedAt: now,
            },
          ]
        : isRunDemo
          ? codeSessions
          : [
              {
                id: "code_demo_fresh",
                title: "New code chat",
                workspaceDir: effectiveSettings.workspaceDir,
                modelSpec: "tavi-turbo/xallmi-lem:latest",
                effort: "high" as const,
                megaThink: false,
                worktree: false,
                runs: [],
                createdAt: now,
                updatedAt: now,
              },
              ...codeSessions,
            ];
      return {
        threads,
        codeSessions: effectiveCodeSessions,
        projects,
        settings: effectiveSettings,
        isQuickMode: params.get("mode") === "quick",
      };
    },
    async getApiHealth(): Promise<ApiHealth> {
      return {
        gatewayReachable: true,
        upstreamReachable: true,
        models: [...OFFICIAL_TAVI_MODELS.map((item) => item.id), "xall-auto"],
        hasKey: true,
      };
    },
    async saveSettings(patch) {
      settings = { ...settings, ...patch, defaultModel: validatedChatModel(patch.defaultModel ?? settings.defaultModel) };
      return settings;
    },
    async listExternalProviders() {
      return [...(settings.externalProviders || [])];
    },
    async saveExternalProvider(input) {
      const prev = settings.externalProviders || [];
      const existing = input.id ? prev.find((p) => p.id === input.id) : undefined;
      const id = existing ? existing.id : slugifyProviderId(input.name, new Set(prev.map((p) => p.id)));
      const nowTs = Date.now();
      const hasKey = input.clearApiKey ? false : Boolean(input.apiKey?.trim() || existing?.hasKey);
      const keyHint = input.clearApiKey
        ? undefined
        : input.apiKey?.trim()
          ? maskApiKey(input.apiKey)
          : existing?.keyHint;
      const record: ExternalApiProvider = {
        id,
        name: input.name.trim() || "Custom API",
        protocol: input.protocol,
        baseUrl: normalizeBaseUrl(input.baseUrl, input.protocol),
        models: Array.from(new Set(input.models.map((m) => m.trim()).filter(Boolean))),
        enabled: input.enabled ?? existing?.enabled ?? true,
        hasKey,
        keyHint,
        createdAt: existing?.createdAt ?? nowTs,
        updatedAt: nowTs,
      };
      const next = existing ? prev.map((p) => (p.id === id ? record : p)) : [...prev, record];
      settings = { ...settings, externalProviders: next };
      return [...next];
    },
    async deleteExternalProvider(providerId) {
      const next = (settings.externalProviders || []).filter((p) => p.id !== providerId);
      settings = { ...settings, externalProviders: next };
      return [...next];
    },
    async testExternalProvider(input) {
      await new Promise((r) => setTimeout(r, 250));
      const models =
        input.protocol === "anthropic"
          ? ["claude-sonnet-4-20250514", "claude-3-7-sonnet-20250219"]
          : input.protocol === "gemini"
            ? ["gemini-2.5-pro", "gemini-2.5-flash"]
            : ["gpt-4.1", "gpt-4.1-mini", "o4-mini"];
      return { ok: true, latencyMs: 142, models };
    },
    async createThread(opts) {
      const t: ChatThread = {
        id: `thr_${Date.now()}`,
        title: opts?.title || "New chat",
        projectId: opts?.projectId ?? null,
        model: opts?.model || settings.defaultModel,
        effort: opts?.effort || settings.defaultEffort,
        megaThink: settings.megaThink,
        messages: [],
        createdAt: Date.now(),
        updatedAt: Date.now(),
      };
      threads = [t, ...threads];
      return t;
    },
    async updateThread(id, patch) {
      const t = threads.find((item) => item.id === id);
      if (!t) return null;
      Object.assign(t, patch, { updatedAt: Date.now() });
      return { ...t };
    },
    async deleteThread(id) {
      threads = threads.filter((t) => t.id !== id);
      return true;
    },
    async deleteThreadArtifact(threadId, messageId, artifactId) {
      const t = threads.find((item) => item.id === threadId);
      if (!t) return null;
      const m = t.messages.find((item) => item.id === messageId);
      if (m) {
        m.content = removeArtifactFromMessageContent(m.content, messageId, artifactId);
        t.updatedAt = Date.now();
      }
      return { ...t, messages: [...t.messages] };
    },
    async createCodeSession(opts) {
      const s: CodeSession = {
        id: `code_${Date.now()}`,
        title: opts?.title || "New code chat",
        workspaceDir: opts?.workspaceDir ?? settings.workspaceDir ?? "",
        modelSpec: opts?.modelSpec || defaultCodeModelSpec(settings.defaultModel),
        effort: opts?.effort || settings.defaultEffort || "high",
        megaThink: opts?.megaThink ?? settings.megaThink ?? false,
        worktree: opts?.worktree ?? false,
        runs: [],
        createdAt: Date.now(),
        updatedAt: Date.now(),
      };
      codeSessions = [s, ...codeSessions];
      return s;
    },
    async updateCodeSession(id, patch) {
      const s = codeSessions.find((item) => item.id === id);
      if (!s) return null;
      Object.assign(s, patch, { updatedAt: Date.now() });
      return { ...s };
    },
    async deleteCodeSession(id) {
      codeSessions = codeSessions.filter((s) => s.id !== id);
      return true;
    },
    async createProject(input) {
      const p: Project = {
        id: `prj_${Date.now()}`,
        ...input,
        files: [],
        createdAt: Date.now(),
        updatedAt: Date.now(),
      };
      projects = [p, ...projects];
      return p;
    },
    async updateProject(id, patch) {
      const p = projects.find((item) => item.id === id);
      if (!p) return null;
      Object.assign(p, patch, { updatedAt: Date.now() });
      return { ...p };
    },
    async deleteProject(id) {
      projects = projects.filter((p) => p.id !== id);
      return true;
    },
    async pickProjectFiles(projectId) {
      return projects.find((p) => p.id === projectId) || null;
    },
    async removeProjectFile(projectId, fileId) {
      const p = projects.find((item) => item.id === projectId);
      if (!p) return null;
      p.files = p.files.filter((f) => f.id !== fileId);
      return { ...p };
    },
    async sendMessage(params) {
      const streamId = `str_${Date.now()}`;
      const userMessage: ChatMessage = {
        id: `msg_u_${Date.now()}`,
        role: "user",
        content: params.content,
        attachments: params.attachments,
        createdAt: Date.now(),
      };
      const assistantMessage: ChatMessage = {
        id: `msg_a_${Date.now()}`,
        role: "assistant",
        content: "",
        thinking: "",
        model: params.model || settings.defaultModel,
        effort: params.effort || settings.defaultEffort,
        createdAt: Date.now(),
      };
      setTimeout(() => {
        for (const cb of streamListeners) {
          cb({ streamId, threadId: params.threadId, type: "thinking_delta", delta: "Analyzing prompt in preview mode..." });
          cb({
            streamId,
            threadId: params.threadId,
            type: "text_delta",
            delta: "Browser preview mode active. Launch Tavi Desktop via Electron to stream live tokens from `Tavi API`.",
          });
          cb({ streamId, threadId: params.threadId, type: "done" });
        }
      }, 120);
      return { streamId, userMessage, assistantMessage };
    },
    async stopStream() {},
    onStreamEvent(cb) {
      streamListeners.add(cb);
      return () => streamListeners.delete(cb);
    },
    onQuickPromote() {
      return () => {};
    },
    async promoteQuickPrompt() {},
    async closeQuickWindow() {},
    async saveArtifactFile() {
      return null;
    },
    async listMcpServers() {
      return { configPath: "~/.config/tavi-desktop/mcp.json", servers: mcpServers };
    },
    async saveMcpServer(name, cfg) {
      mcpServers = [
        ...mcpServers.filter((s) => s.name !== name),
        { name, command: cfg.command, args: cfg.args || [], disabled: Boolean(cfg.disabled), connected: !cfg.disabled, tools: [] },
      ];
      return mcpServers;
    },
    async removeMcpServer(name) {
      mcpServers = mcpServers.filter((s) => s.name !== name);
      return mcpServers;
    },
    async reloadMcpServers() {
      return mcpServers;
    },
    async pickWorkspaceDir() {
      return settings.workspaceDir;
    },
    async activateWorkspaceDir(dir) {
      settings = { ...settings, workspaceDir: dir };
      return settings;
    },
    async getWorkspaceTree() {
      return demoTree;
    },
    async readWorkspaceFile(fp) {
      return {
        content: `// Preview of ${fp}\nexport const TAVI_GATEWAY = "http://127.0.0.1:8787";\n`,
        truncated: false,
      };
    },
    async getWorkspaceGit() {
      const params = new URLSearchParams(window.location.search);
      if (params.get("nonGitDemo") === "1") {
        const limited = params.get("nonGitLimited") === "1";
        return {
          ...demoGit,
          isGitRepo: false,
          mode: "snapshot" as const,
          branch: "",
          snapshotLimited: limited,
          canInitGit: !limited,
        };
      }
      return { ...demoGit, mode: "git" as const, canInitGit: false };
    },
    async discardWorkspaceFile() {
      return { ok: true };
    },
    async resetWorkspaceBaseline() {
      return {
        isGitRepo: false,
        mode: "snapshot" as const,
        branch: "",
        statusLines: [],
        diff: "",
        files: [],
        totalAdded: 0,
        totalRemoved: 0,
        canInitGit: true,
      };
    },
    async initWorkspaceGit() {
      return { ok: true };
    },
    async runCodeAgent({ prompt, permissionMode = "workspace-write", worktree = false }) {
      const runId = `run_${Date.now()}`;
      setTimeout(() => {
        for (const cb of codeListeners) {
          cb({
            runId,
            type: "reasoning",
            chunk: `Разбираю задачу: ${prompt.slice(0, 80)}`,
            thinkingMs: 920,
          });
          cb({
            runId,
            type: "tool",
            toolStep: {
              id: `t_${Date.now()}`,
              tool: "read",
              title: "read",
              status: "completed",
              input: { path: "electron/apiClient.ts" },
              output: "Read file electron/apiClient.ts, lines 1-42",
              durationMs: 45,
            },
            chunk: "[read] electron/apiClient.ts\n",
          });
          cb({
            runId,
            type: "answer",
            chunk: `Готово по задаче **${prompt}**.\n\n- Проверил \`electron/apiClient.ts\` — проблем с обработкой потока нет.\n- Все unit-тесты проходят чисто.`,
          });
          cb({ runId, type: "exit", exitCode: 0 });
        }
      }, 150);
      return {
        runId,
        checkpointId: permissionMode === "read-only" ? undefined : `ckpt_demo_${Date.now()}`,
        effectiveWorktree: worktree,
        permissionMode,
      };
    },
    async stopCodeAgent() {},
    onCodeRunEvent(cb) {
      codeListeners.add(cb);
      return () => codeListeners.delete(cb);
    },
    async runShellCommand({ command }) {
      const taskId = `sh_${Date.now()}`;
      setTimeout(() => {
        for (const cb of shellListeners) {
          cb({ taskId, type: "stdout", chunk: `$ ${command}\n4 passed (8 tests) in 0.34s\n` });
          cb({ taskId, type: "exit", exitCode: 0 });
        }
      }, 120);
      return { taskId };
    },
    async stopShellCommand() {},
    onShellEvent(cb) {
      shellListeners.add(cb);
      return () => shellListeners.delete(cb);
    },
    async listWorkspaceArtifacts(dir) {
      if (!dir) return [];
      return workspaceArtifacts;
    },
    async saveWorkspaceNote(_dir, title, content) {
      const entry: WorkspaceArtifactEntry = {
        id: `note_${Date.now()}`,
        title,
        relPath: `notes/${title}.md`,
        source: "note",
        updatedAt: Date.now(),
        content,
      };
      workspaceArtifacts = [entry, ...workspaceArtifacts];
      return entry;
    },
    async deleteWorkspaceNote(id) {
      workspaceArtifacts = workspaceArtifacts.filter((a) => a.id !== id);
      return true;
    },
    async listSideQuestions() {
      return sideQuestions;
    },
    async askSideQuestion({ dir, prompt, model }) {
      const rec: SideQuestionRecord = {
        id: `sq_${Date.now()}`,
        workspaceDir: dir,
        title: prompt.slice(0, 52),
        prompt,
        answer: "Demo preview answer. Run inside Electron with Tavi API active for live answers.",
        model: model || settings.defaultModel,
        status: "done",
        createdAt: Date.now(),
      };
      sideQuestions = [rec, ...sideQuestions];
      return rec;
    },
    async deleteSideQuestion(id) {
      sideQuestions = sideQuestions.filter((q) => q.id !== id);
      return true;
    },
    async listSkills(): Promise<SkillEntry[]> {
      return [...demoInstalledSkills];
    },
    async readSkill(skillId: string) {
      const found = demoInstalledSkills.find((s) => s.id === skillId);
      if (!found) return null;
      return {
        skill: found,
        content: `# ${found.name}\n\n${found.description}\n\n## Правила работы\n- Проверяй первопричины напрямую в коде.\n- Запускай сборку и тесты перед завершением задачи.`,
      };
    },
    async fetchSkillStore() {
      return demoStoreManifest;
    },
    async previewStoreSkill(skillPath: string) {
      const found = demoStoreManifest.skills.find((s) => s.path === skillPath);
      const title = found?.id || skillPath;
      const desc = found?.description || "Tavi skill package.";
      return {
        content: `# ${title}\n\n${desc}\n\n## Рабочий протокол\n1. Определи домен задачи и проверь локальный контекст в файлах.\n2. Составь пошаговый план до внесения правок.\n3. Подтверди результат сборкой и тестами.\n\n## Чеклист качества\n- Проверены краевые случаи и обработка ошибок.\n- Нет хардкод-путей и утечек секретов.`,
      };
    },
    async installStoreSkill({ skill, scope }) {
      demoInstalledSkills = [
        {
          id: skill.id,
          name: skill.name,
          description: skill.description,
          source: scope,
          filePath: `~/.agents/skills/${skill.id}/SKILL.md`,
          installedVersion: skill.version,
          installedRepo: demoStoreManifest.repo,
        },
        ...demoInstalledSkills.filter((s) => s.id !== skill.id),
      ];
      return { ok: true, installedDir: `~/.agents/skills/${skill.id}` };
    },
    async uninstallStoreSkill({ skillId }) {
      demoInstalledSkills = demoInstalledSkills.filter((s) => s.id !== skillId);
      return { ok: true };
    },
    async forkThread(threadId, upToMessageId) {
      const src = threads.find((t) => t.id === threadId);
      if (!src) return null;
      const idx = src.messages.findIndex((m) => m.id === upToMessageId);
      if (idx < 0) return null;
      const forked = {
        ...src,
        id: `thr_fork_${Date.now()}`,
        title: `${src.title} (branch)`,
        forkedFromThreadId: src.id,
        forkedFromMessageId: upToMessageId,
        messages: src.messages.slice(0, idx + 1).map((m) => ({ ...m, id: crypto.randomUUID() })),
        createdAt: Date.now(),
        updatedAt: Date.now(),
      };
      threads = [forked, ...threads];
      return forked;
    },
    async promoteCompareWinner(params) {
      const created = {
        id: `thr_cmp_${Date.now()}`,
        title: params.prompt.slice(0, 56),
        projectId: params.projectId ?? null,
        model: params.model,
        effort: params.effort,
        megaThink: false,
        messages: [
          { id: `m_u_${Date.now()}`, role: "user" as const, content: params.prompt, createdAt: Date.now() },
          {
            id: `m_a_${Date.now() + 1}`,
            role: "assistant" as const,
            content: params.answer,
            thinking: params.thinking,
            model: params.model,
            effort: params.effort,
            metrics: params.metrics,
            createdAt: Date.now() + 1,
          },
        ],
        createdAt: Date.now(),
        updatedAt: Date.now(),
      };
      threads = [created, ...threads];
      return created;
    },
    async compareModels({ modelA, modelB }) {
      const compareId = "cmp_demo_" + Date.now();
      const timers: number[] = [];
      const send = (event: Omit<CompareStreamEvent, "compareId">) => {
        for (const listener of compareListeners) listener({ ...event, compareId });
      };
      const ru = settings.language === "ru";
      const answers = [
        ru ? "Вынеси подсчёт в **чистую функцию**. Передавай список сообщений и лимит модели. Тогда индикатор контекста можно тестировать отдельно от интерфейса." :
          "Use a **pure function** that takes the messages and model limit. You can then test the context indicator separately from the UI.",
        ru ? "Сначала проверь три случая.\n\n- Пустой чат показывает ноль.\n- Большой ответ обновляет шкалу.\n- Смена модели сразу пересчитывает доступный остаток." :
          "Start with three cases.\n\n- An empty chat reads zero.\n- A long response updates the bar.\n- A model change recalculates the available space.",
      ];
      send({ slot: "b", type: "queued" });
      for (const slot of ["a", "b"] as const) {
        const i = slot === "a" ? 0 : 1;
        const later = (ms: number, fn: () => void) => timers.push(window.setTimeout(fn, i * 520 + ms));
        later(60, () => send({ slot, type: "routed", routedModel: i ? modelB : modelA }));
        later(240, () => send({ slot, type: "text_delta", delta: answers[i] }));
        later(480, () => {
          send({ slot, type: "done", metrics: { isLocal: true, tokensPerSec: i ? 45 : 63, ttftMs: i ? 270 : 204 } });
          if (i === 1) compareTimers.delete(compareId);
        });
      }
      compareTimers.set(compareId, timers);
      return { compareId, mode: "sequential" as const };
    },
    async stopCompare(id) {
      compareTimers.get(id)?.forEach((timer) => clearTimeout(timer));
      compareTimers.delete(id);
    },
    onCompareEvent(cb) {
      compareListeners.add(cb);
      return () => compareListeners.delete(cb);
    },
    async getHardwareSnapshot() {
      return {
        gpus: [{ id: 0, vendor: "nvidia" as const, name: "Demo RTX 4060 Laptop", totalMb: 8188, usedMb: 5120, freeMb: 3068, utilPct: 24, tempC: 48 }],
        ramTotalGb: 32,
        ramUsedGb: 12.4,
        ramFreeGb: 19.6,
        cpuCores: 16,
        platform: "linux",
        arch: "x64",
        recommendations: {
          "xallbi-nam": { badge: "hybrid" as const, noteRu: "GPU + RAM · ClassLRU и UVA", noteEn: "GPU + RAM · ClassLRU and UVA" },
          "xallmi-lem": { badge: "hybrid" as const, noteRu: "512K гибрид (--fit on · 16 t/s)", noteEn: "512K hybrid (--fit on · 16 t/s)" },
          "xallbi-ion": { badge: "cpu-moe" as const, noteRu: "1M нативно через --cpu-moe (15–20 t/s)", noteEn: "1M native via --cpu-moe (15–20 t/s)" },
        },
        sampledAt: Date.now(),
      };
    },
    async getNetworkAudit() {
      return { localRequests: 4, cloudRequests: 0, cloudBytesOut: 0, registryRequests: 0, recent: [] };
    },
    async clearNetworkAudit() {
      return { localRequests: 0, cloudRequests: 0, cloudBytesOut: 0, registryRequests: 0, recent: [] };
    },
    async listOfficialModels() {
      return {
        modelsDir: "~/Models/GGUF",
        models: OFFICIAL_TAVI_MODELS.map((item) => ({
          ...item, installed: item.id === "xallmi-lem", localSizeBytes: item.id === "xallmi-lem" ? item.sizeBytes : 0,
          partialBytes: item.id === "xallbi-ion" ? Math.round(item.sizeBytes * .41) : 0,
        })),
      };
    },
    async pickModelsDir() {
      return null;
    },
    async startModelDownload(modelId) {
      return { modelId, status: "cancelled" as const, downloadedBytes: 0, totalBytes: 0, speedBps: 0 };
    },
    async cancelModelDownload() {
      return false;
    },
    async deleteOfficialModel() {
      return false;
    },
    onModelDownloadEvent() {
      return () => {};
    },
    async pickProjectFolder(projectId) {
      return { project: projects.find((p) => p.id === projectId) || null, addedCount: 0, skippedCount: 0 };
    },
    async searchProjectRag() {
      return [];
    },
    async compactThread({ threadId }) {
      const target = threads.find((t) => t.id === threadId);
      if (!target || target.messages.length <= 2) {
        return { thread: target || null, compactedCount: 0, beforeTokens: 0, afterTokens: 0 };
      }
      const kept = target.messages.slice(-2);
      const count = target.messages.length - kept.length;
      target.messages = [
        {
          id: `msg_cmp_${Date.now()}`,
          role: "assistant",
          content: `### Compacted Context (${count} messages)\n- Preserved recent decisions and state.`,
          isCompactSummary: true,
          compactedCount: count,
          createdAt: Date.now(),
        },
        ...kept,
      ];
      return { thread: { ...target }, compactedCount: count, beforeTokens: 4200, afterTokens: 980 };
    },
    async getWorkspaceInstructions(dir) {
      return {
        workspaceDir: dir,
        repoPath: `${dir}/AGENTS.md`,
        repoExists: true,
        repoContent: "# AGENTS.md\n\n- Run `bun run typecheck` and `bun run test` after edits.\n",
        globalPath: "~/.config/tavi/AGENTS.md",
        globalExists: false,
        globalContent: "",
        combined: "# AGENTS.md\n\n- Run `bun run typecheck` and `bun run test` after edits.",
      };
    },
    async saveWorkspaceInstructions({ dir, content }) {
      return {
        workspaceDir: dir,
        repoPath: `${dir}/AGENTS.md`,
        repoExists: true,
        repoContent: content,
        globalPath: "~/.config/tavi/AGENTS.md",
        globalExists: false,
        globalContent: "",
        combined: content,
      };
    },
    async initWorkspaceInstructions(dir) {
      const draft = "# AGENTS.md — Demo Workspace\n\n## Build & Test\n- `bun run test`\n";
      return {
        draft,
        snapshot: {
          workspaceDir: dir,
          repoPath: `${dir}/AGENTS.md`,
          repoExists: true,
          repoContent: draft,
          globalPath: "~/.config/tavi/AGENTS.md",
          globalExists: false,
          globalContent: "",
          combined: draft,
        },
      };
    },
    async listCheckpoints() {
      return [];
    },
    async rollbackCheckpoint() {
      return { ok: true, restoredFiles: [], deletedFiles: [] };
    },
    async listAutomations() {
      return [];
    },
    async saveAutomation(input) {
      const nowTs = Date.now();
      return {
        id: input.id || `auto_demo_${nowTs}`,
        name: input.name,
        workspaceDir: input.workspaceDir,
        kind: input.kind,
        prompt: input.prompt,
        intervalMinutes: input.intervalMinutes,
        modelSpec: input.modelSpec || "tavi-turbo/xallmi-lem:latest",
        permissionMode: input.permissionMode || "workspace-write",
        enabled: Boolean(input.enabled),
        runs: [],
        createdAt: nowTs,
        updatedAt: nowTs,
      };
    },
    async deleteAutomation() {
      return true;
    },
    async runAutomationNow() {
      return null;
    },
    onAutomationsChanged() {
      return () => {};
    },
    async windowControl() {},
  };
}
