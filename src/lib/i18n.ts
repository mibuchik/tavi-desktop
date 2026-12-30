import type { AppLanguage, AppTheme, EffortLevel } from "./types";

export interface UiStrings {
  // Titlebar & window controls
  appName: string;
  minimize: string;
  maximize: string;
  close: string;

  // Sidebar
  workspaceNav: string;
  shell: {
    showSidebar: string; hideSidebar: string; find: string; searchPlaceholder: string;
    go: string; navigate: string; actions: string; nextLight: string; nextDark: string;
    noMatch: string; recent: string; today: string; yesterday: string; older: string;
    cloud: string; previous: string; next: string; shortcuts: string;
  };
  newChat: string;
  alreadyInNewChat: string;
  newCodeChat: string;
  alreadyInNewCodeChat: string;
  tabChat: string;
  tabProjects: string;
  tabCode: string;
  tabStore: string;
  filterChats: string;
  recentChats: string;
  noMatchingChats: string;
  deleteChat: string;
  filterCodeChats: string;
  recentCodeChats: string;
  noMatchingCodeChats: string;
  deleteCodeChat: string;
  checkingApi: string;
  apiOnline: string;
  apiGatewayBusy: string;
  apiOffline: string;
  refreshStatus: string;
  settingsAndMcp: string;
  mcpUnit: string;

  // Chat view
  heroTitle: string;
  heroSubtitle: string;
  starters: Array<{ title: string; desc: string; prompt: string }>;
  thinkingNow: string;
  thoughtFor: (secs: string) => string;
  reasoningTrace: string;
  toolInput: string;
  toolOutput: string;
  toolStatus: Record<"running" | "done" | "error", string>;
  generating: string;
  artifactOpenHint: string;
  copy: string;
  copied: string;

  // Composer
  composerPlaceholder: string;
  attachFiles: string;
  modelLabel: string;
  effortPrefix: string;
  effortLabel: string;
  megaThinkTitle: string;
  projectLabel: string;
  noProject: string;
  projectPrefix: string;
  stopGeneration: string;
  returnToStream: string;
  sendMessage: string;
  removeItem: (name: string) => string;

  // Models & Efforts
  modelDescriptions: Record<string, string>;
  effortLabels: Record<EffortLevel, string>;
  effortDescriptions: Record<EffortLevel, string>;

  // Artifacts pane
  preview: string;
  code: string;
  copySource: string;
  saveToFile: string;
  expandPane: string;
  restoreWidth: string;
  closePane: string;
  deleteArtifact: string;
  artifactVersion: string;

  // Projects view
  projectsTitle: string;
  projectsSubtitle: string;
  projectUI: {
    unsaved: string; discard: string; search: string; noMatches: string; truncated: string;
    removeProject: (name: string) => string; removeFile: (name: string) => string; dirtyHint: string;
  };
  newProject: string;
  noProjectsYet: string;
  noDescription: string;
  filesCount: (n: number) => string;
  startChatInProject: string;
  saveChanges: string;
  saved: string;
  deleteProject: string;
  projectName: string;
  projectDescription: string;
  projectSystemPrompt: string;
  projectFilesHeading: (n: number) => string;
  attachLocalFiles: string;
  noProjectFiles: string;
  selectOrCreateProject: string;
  defaultNewProjectName: string;
  defaultNewProjectDesc: string;
  defaultNewProjectPrompt: string;

  // Code workspace
  codeTitle: string;
  playback: {
    title: string; run: string; checkpoint: string; prompt: string; result: string;
    output: string; input: string; jump: string; play: string; pause: string; live: string;
    clear: string; attached: string; complete: string; empty: string; seconds: string;
    latest: string; recent: string; draft: string; pin: string; unpin: string; hint: string;
  };
  changedCount: (n: number) => string;
  refresh: string;
  openFolder: string;
  filesHeading: string;
  noFilesVisible: string;
  gitStatusAndDiff: string;
  filePreview: string;
  gitDiffTab: string;
  fileTab: string;
  notGitRepo: string;
  workingTreeClean: (branch: string) => string;
  changedFilesLabel: string;
  clickFileHint: string;
  codeAgentTitle: string;
  running: string;
  idle: string;
  codeConsoleReady: string;
  codePromptPlaceholder: string;
  stopAgent: string;
  runCodeAgent: string;
  stoppedByUser: string;
  processExited: (code: number) => string;
  codeRecentRepos: string;
  codeToggleInspector: string;
  codeChangesTab: string;
  codeFilesTab: string;
  codeAllChanges: string;
  codeFilterFiles: string;
  codeAttachContext: string;
  codeDiscardFile: string;
  codeConfirmDiscard: string;
  codeCancel: string;
  codeContinueSession: string;
  codeContinueHint: string;
  codeWorktree: string;
  codeWorktreeHint: string;
  codeClearHistory: string;
  codeRerun: string;
  codeDoneBadge: string;
  codeFailedBadge: string;
  codeHeroTitle: string;
  codeHeroSubtitle: string;
  codeStarters: Array<{ title: string; desc: string; prompt: string }>;
  codeCopyDiff: string;
  codeOpenFile: string;
  codeNoDiffForFile: string;
  snapshotModeBadge: string;
  snapshotClean: string;
  snapshotResetBaseline: string;
  snapshotInitGit: string;
  snapshotLimitedHint: string;
  codeNoFolderTitle: string;
  codeNoFolderDesc: string;
  codeSaveArtifact: string;
  codeSavedArtifact: string;
  codeWorkTrace: string;
  codeThinkingLabel: string;
  codeToolsCount: (n: number) => string;
  codeRawLogLabel: string;
  codeWorkingStatus: string;
  // Code Overview right panel
  ovTitle: string;
  ovBack: string;
  ovReview: string;
  ovFiles: string;
  ovTerminal: string;
  ovExtensions: string;
  ovSkills: string;
  ovSkillsSearch: string;
  ovNoSkills: string;
  ovUseSkill: string;
  ovMcpSection: string;
  ovSubagents: string;
  ovSideQuestions: string;
  ovBackgroundTasks: string;
  ovArtifacts: string;
  ovSeeAll: string;
  ovShowLess: string;
  ovNoSubagents: string;
  ovNoSideQuestions: string;
  ovNoBackgroundTasks: string;
  ovNoArtifacts: string;
  ovLaunchSubagent: string;
  ovSubagentPlaceholder: string;
  ovAskSideQuestion: string;
  ovSideQuestionPlaceholder: string;
  ovTerminalPlaceholder: string;
  ovTerminalRun: string;
  ovTerminalEmpty: string;
  ovOpenMcpSettings: string;
  ovNoMcpConnected: string;
  ovNewNote: string;
  ovNoteTitlePlaceholder: string;
  ovNoteBodyPlaceholder: string;
  ovSaveNote: string;
  ovThinking: string;
  // Slash command menu
  slashMenuLabel: string;
  slashMenuKeysHint: string;
  slashCatPanel: string;
  slashCatAgent: string;
  slashCatWorkflow: string;
  slashCatSession: string;
  slashTriggerTitle: string;

  // Skills Store
  storeTitle: string;
  storePlugins: string;
  storeTopics: string;
  storeTarget: string;
  storeConfirmRemoval: (name: string) => string;
  storeSubtitle: (count: number, repo: string) => string;
  storeFeaturedBadge: string;
  storeSearchPlaceholder: string;
  storeAllCategories: string;
  storeInstalledFilter: string;
  storeScopeGlobal: string;
  storeScopeRepo: string;
  storeInstall: string;
  storeInstalling: string;
  storeInstalled: string;
  storeUpdate: string;
  storeUninstall: string;
  storePreview: string;
  storeLoading: string;
  storeLoadError: string;
  storeOffline: string;
  storeRetry: string;
  storeEmptyMatch: string;
  storeFilesCount: (n: number) => string;
  storeOpenStore: string;
  storeRegistryRepoLabel: string;
  storePreviewLoading: string;
  storePreviewFilesTitle: string;
  storeInstalledIn: (scope: "global" | "repo") => string;

  // Settings dialog
  settingsTitle: string;
  tabAppearance: string;
  tabApi: string;
  tabMcp: string;
  tabQuick: string;
  languageHeading: string;
  languageHint: string;
  themeHeading: string;
  themeHint: string;
  reduceMotion: string;
  reduceMotionHint: string;
  themes: Record<AppTheme, { name: string; desc: string }>;
  apiUrlLabel: string;
  apiKeyPathLabel: string;
  defaultModelLabel: string;
  defaultEffortLabel: string;
  saveApiSettings: string;
  externalApisHeading: string;
  externalApisHint: string;
  externalApisEmpty: string;
  externalPresetsLabel: string;
  externalAddTitle: string;
  externalEditTitle: string;
  externalNameLabel: string;
  externalProtocolLabel: string;
  externalBaseUrlLabel: string;
  externalApiKeyLabel: string;
  externalApiKeySavedHint: (hint: string) => string;
  externalClearSavedKey: string;
  externalModelsLabel: string;
  externalModelsHint: string;
  externalTestBtn: string;
  externalTestingBtn: string;
  externalTestOk: (ms: number, count: number) => string;
  externalSaveBtn: string;
  externalCancelBtn: string;
  externalEditBtn: string;
  externalModelsCount: (n: number) => string;
  externalKeyStored: string;
  externalNoKey: string;
  externalUseFetchedModels: string;
  externalProtocolNames: Record<"openai-compatible" | "anthropic" | "gemini", string>;
  externalProtocolDescs: Record<"openai-compatible" | "anthropic" | "gemini", string>;
  closeBtn: string;
  mcpConfigPrefix: string;
  reloadAll: string;
  noMcpServers: string;
  mcpToolsCount: (n: number) => string;
  enable: string;
  disable: string;
  addMcpTitle: string;
  mcpNamePlaceholder: string;
  mcpCmdPlaceholder: string;
  mcpArgsPlaceholder: string;
  addAndConnect: string;
  quickEntryIntro: string;
  quickEntryHint: string;

  // Quick Entry
  quickPlaceholder: string;
  quickFooterHint: string;
  quickOpenAction: string;

  // v0.2.0: Models, Hardware Telemetry, Network Audit, Compare & RAG
  tabCompare: string;
  tabModels: string;
  map: {
    title: string; branch: string; point: string; current: string; center: string; jump: string;
    fresh: string; question: string; response: string; zoomIn: string; zoomOut: string; tip: string;
  };
  branchBadge: string;
  forkFromHere: string;
  forkFromHereHint: string;
  ragSourcesCount: (n: number) => string;
  ragEnabledBadge: string;
  ragDisabledBadge: string;
  indexLocalFolder: string;
  ragFolderImported: (added: number, skipped: number) => string;
  ragTestPlaceholder: string;
  ragTestButton: string;
  modelsTitle: string;
  modelsSubtitle: string;
  library: {
    all: string; installed: string; transfers: string; empty: string; estimates: string; details: string;
    requirements: string; noData: string; command: string; copyFailed: string;
    updateAvailable: string; installUpdate: string; previousRelease: string; previousLabel: string;
  };
  gpuUnavailable: string;
  networkAuditTitle: string;
  zeroCloudBadge: string;
  cloudRequestsCount: (n: number) => string;
  localRequestsLabel: string;
  registryRequestsLabel: string;
  cloudRequestsLabel: string;
  inspectLog: string;
  hideLog: string;
  clearLog: string;
  noNetworkEvents: string;
  modelsFolderLabel: string;
  changeFolder: string;
  modelInstalled: string;
  downloadModel: string;
  resumeDownload: string;
  cancelDownload: string;
  deleteModel: string;
  verifyingSha256: string;
  downloadError: string;
  arena: {
    blind: string; blindHint: string; reveal: string; pick: string; chosen: string; hidden: string;
    reset: string; swap: string; failed: string; paused: string; revealHint: string;
  };
  compareTitle: string;
  compareSubtitle: string;
  compareModeSequential: string;
  compareModeParallel: string;
  compareQueued: string;
  compareQueuedHint: string;
  compareEmptySlot: string;
  comparePlaceholder: string;
  runCompare: string;
  continueWithWinner: string;

  // v0.3.0: Workspace Memory (AGENTS.md), Permissions, Checkpoints, Compact/Status, Diff Comments & Automations
  agentsMdLabel: string;
  agentsMdLoaded: string;
  agentsMdMissing: string;
  agentsMdEditorTitle: string;
  agentsMdRepoTab: string;
  agentsMdGlobalTab: string;
  agentsMdGenerateBtn: string;
  agentsMdSaveBtn: string;
  agentsMdSavedNotice: string;
  agentsMdHint: string;
  permissionModeLabel: string;
  permissionLabels: Record<"read-only" | "workspace-write" | "full-auto", string>;
  permissionDescriptions: Record<"read-only" | "workspace-write" | "full-auto", string>;
  homeFullAutoBadge: string;
  undoCheckpointBtn: string;
  undoIncomplete: string;
  undoRolledBackBadge: string;
  undoRunningLabel: string;
  contextUsageTitle: (used: string, limit: string, pct: number) => string;
  compactingNow: string;
  compactDoneToast: (count: number, before: string, after: string) => string;
  compactNothingToDo: string;
  diffScopeUncommitted: string;
  diffScopeBasePrefix: string;
  diffAddComment: string;
  diffCommentPlaceholder: string;
  diffCommentSave: string;
  diffQueuedCount: (n: number) => string;
  diffSendCommentsToAgent: string;
  diffClearComments: string;
  ovAutomations: string;
  automationsEmpty: string;
  automationsCreateTitle: string;
  automationsNamePlaceholder: string;
  automationsPromptPlaceholder: string;
  automationsKindAgent: string;
  automationsKindShell: string;
  automationsIntervalLabel: string;
  automationsAddBtn: string;
  automationsRunNow: string;
  automationsNeverRan: string;
  automationsNextRun: (mins: number) => string;
  automationsLogsTitle: string;
}

function ruFilesWord(n: number): string {
  const mod100 = n % 100;
  const mod10 = n % 10;
  if (mod100 >= 11 && mod100 <= 14) return "файлов";
  if (mod10 === 1) return "файл";
  if (mod10 >= 2 && mod10 <= 4) return "файла";
  return "файлов";
}

function ruToolsWord(n: number): string {
  const mod100 = n % 100;
  const mod10 = n % 10;
  if (mod100 >= 11 && mod100 <= 14) return "инструментов";
  if (mod10 === 1) return "инструмент";
  if (mod10 >= 2 && mod10 <= 4) return "инструмента";
  return "инструментов";
}

const RU: UiStrings = {
  appName: "Tavi Desktop",
  minimize: "Свернуть окно",
  shell: {
    showSidebar: "Развернуть панель", hideSidebar: "Свернуть панель", find: "Поиск и команды",
    searchPlaceholder: "Найти чат, проект, папку или команду", go: "Открыть", navigate: "Выбрать",
    actions: "Команды", nextLight: "Включить светлую тему", nextDark: "Включить тёмную тему",
    noMatch: "Попробуйте другое название или часть пути.", recent: "Недавние", today: "Сегодня",
    yesterday: "Вчера", older: "Ранее", cloud: "В облако", previous: "Назад", next: "Вперёд",
    shortcuts: "Горячие клавиши",
  },
  maximize: "Развернуть окно",
  close: "Закрыть окно",

  workspaceNav: "Навигация",
  newChat: "Новый чат",
  alreadyInNewChat: "Вы уже в новом пустом чате",
  newCodeChat: "Новый код-чат",
  alreadyInNewCodeChat: "Вы уже в новом пустом код-чате",
  tabChat: "Чат",
  tabProjects: "Проекты",
  tabCode: "Код",
  tabStore: "Магазин",
  filterChats: "Поиск чатов...",
  recentChats: "Недавние чаты",
  noMatchingChats: "Ничего не найдено.",
  deleteChat: "Удалить чат",
  filterCodeChats: "Поиск код-чатов...",
  recentCodeChats: "Недавние код-чаты",
  noMatchingCodeChats: "Код-чаты не найдены.",
  deleteCodeChat: "Удалить код-чат",
  checkingApi: "Проверка Tavi API...",
  apiOnline: "Tavi API · Онлайн",
  apiGatewayBusy: "Шлюз активен · GPU занят",
  apiOffline: "Tavi API недоступен",
  refreshStatus: "Обновить статус",
  settingsAndMcp: "Настройки и MCP",
  mcpUnit: "MCP",

  heroTitle: "Что создадим сегодня?",
  heroSubtitle:
    "Локальное рассуждение с Thread 1, Dabl 1 и Fimno 1 через Tavi API с изолированными Артефактами, Проектами, Code Workspace и stdio MCP.",
  starters: [
    {
      title: "Создать виджет",
      desc: "Живой HTML/SVG-виджет с предпросмотром прямо в правой песочнице.",
      prompt: "Сделай интерактивный HTML/JS калькулятор скорости инференса (tok/s и задержка) как артефакт.",
    },
    {
      title: "Проверить код",
      desc: "Найти утечку блокировок и предложить минимальный чистый фикс с Fimno 1.",
      prompt: "Разбери, как правильно освобождать семафор в однопоточной asyncio-очереди GPU при обрыве SSE-клиента.",
    },
    {
      title: "Построить схему",
      desc: "Визуализировать сервисы, границы IPC и потоки данных полностью оффлайн.",
      prompt: "Нарисуй Mermaid flowchart: Electron main -> preload -> Tavi API -> локальные stdio MCP серверы.",
    },
    {
      title: "Написать скрипт",
      desc: "Чистый код с типизацией, защитой от краевых случаев и тестами pytest.",
      prompt: "Напиши потоковый JSONL-парсер на Python без зависимостей с тестами pytest.",
    },
  ],
  thinkingNow: "Думаю...",
  thoughtFor: (secs) => `Размышление: ${secs} с`,
  reasoningTrace: "Ход рассуждений",
  toolInput: "Входные параметры",
  toolOutput: "Результат",
  toolStatus: {
    running: "выполняется",
    done: "готово",
    error: "ошибка",
  },
  generating: "Генерация ответа...",
  artifactOpenHint: "Нажмите, чтобы открыть в песочнице",
  copy: "Копировать",
  copied: "Скопировано",

  composerPlaceholder: "Спросите Tavi или прикрепите файл…",
  attachFiles: "Прикрепить файлы или изображения",
  modelLabel: "Модель",
  effortPrefix: "Режим",
  effortLabel: "Глубина рассуждения",
  megaThinkTitle: "Включить глубокий режим MegaThink",
  projectLabel: "Контекст проекта",
  noProject: "Без проекта",
  projectPrefix: "Проект",
  stopGeneration: "Остановить генерацию",
  returnToStream: "Перейти в чат, где Tavi сейчас отвечает",
  sendMessage: "Отправить сообщение",
  removeItem: (name) => `Удалить ${name}`,

  modelDescriptions: {
    "xallbi-nam": "На базе Qwen4 · окно до 1M токенов",
    "xallmi-lem": "До 512K токенов · Q4_K_M · 5,6 ГБ",
    "xallbi-ion": "До 1M токенов · IQ4_XS · 32 ГБ",
    "xall-auto": "Автоматический выбор модели через Tavi API",
  },
  effortLabels: {
    ultra_low: "Ultra Low",
    low: "Low",
    advanced: "Advanced",
    high: "High",
    mega: "Mega",
    ultra: "Ultra",
    over_ultra: "Over Ultra",
  },
  effortDescriptions: {
    ultra_low: "Мгновенный ответ без лишнего обдумывания",
    low: "Лёгкое рассуждение для простых вопросов",
    advanced: "Сбалансированная глубина анализа",
    high: "Рекомендуемый режим для кода и архитектуры",
    mega: "Глубокая пошаговая проработка",
    ultra: "Максимальный бюджет на сложные задачи",
    over_ultra: "Экстремальный поиск решений и верификация",
  },

  preview: "Превью",
  code: "Код",
  copySource: "Копировать исходник",
  saveToFile: "Сохранить в файл",
  expandPane: "Развернуть панель",
  restoreWidth: "Обычная ширина",
  closePane: "Закрыть панель артефакта",
  deleteArtifact: "Удалить артефакт",
  artifactVersion: "Версия артефакта",

  projectsTitle: "Проекты",
  projectsSubtitle: "Чаты одного проекта используют общие инструкции и файлы.",
  projectUI: {
    unsaved: "Есть правки", discard: "Отменить правки", search: "Искать в файлах проекта",
    noMatches: "Совпадений нет", truncated: "Показано начало файла",
    removeProject: (name) => `Удалить проект «${name}» и его индекс? Чаты сохранятся.`,
    removeFile: (name) => `Убрать «${name}» из проекта? Исходный файл останется на диске.`,
    dirtyHint: "Сохраните изменения, чтобы использовать их в чате.",
  },
  newProject: "Новый проект",
  noProjectsYet: "Проектов пока нет. Создайте проект, чтобы закрепить инструкции и справочные файлы.",
  noDescription: "Без описания",
  filesCount: (n) => `${n} ${ruFilesWord(n)}`,
  startChatInProject: "Начать чат в проекте",
  saveChanges: "Сохранить",
  saved: "Сохранено",
  deleteProject: "Удалить проект",
  projectName: "Название проекта",
  projectDescription: "Описание",
  projectSystemPrompt: "Системные инструкции",
  projectFilesHeading: (n) => `Файлы знаний проекта (${n})`,
  attachLocalFiles: "Добавить файлы",
  noProjectFiles: "Файлы ещё не прикреплены. Добавьте спецификации, README или исходники, чтобы чаты всегда опирались на них.",
  selectOrCreateProject: "Выберите или создайте проект для редактирования инструкций и файлов.",
  defaultNewProjectName: "Новый проект",
  defaultNewProjectDesc: "Рабочее пространство с отдельными инструкциями и локальными файлами.",
  defaultNewProjectPrompt: "Отвечай кратко и по делу, сверяйся с прикреплёнными файлами проекта и указывай краевые случаи.",

  codeTitle: "Code Workspace",
  changedCount: (n) => `изм.: ${n}`,
  refresh: "Обновить",
  openFolder: "Открыть папку",
  filesHeading: "Файлы",
  noFilesVisible: "Файлы не найдены.",
  gitStatusAndDiff: "Git Status и Diff",
  filePreview: "Просмотр файла",
  gitDiffTab: "Git Diff",
  fileTab: "Файл",
  notGitRepo: "Выбранная папка не является Git-репозиторием.",
  workingTreeClean: (branch) => `Рабочее дерево чистое (ветка ${branch}).`,
  changedFilesLabel: "Изменённые файлы:",
  clickFileHint: "Нажмите на любой файл слева, чтобы открыть его содержимое.",
  codeAgentTitle: "Tavi Code Agent",
  running: "Работает",
  idle: "Ожидает",
  codeConsoleReady: "Готов к работе. Выберите репозиторий и запустите задачу через Tavi Code с живым просмотром Git Diff.\n",
  codePromptPlaceholder: "Опишите задачу или добавьте @файл…",
  stopAgent: "Остановить",
  runCodeAgent: "Запустить",
  stoppedByUser: "\n[остановлено пользователем]\n",
  processExited: (code) => `\n[процесс завершился с кодом ${code}]\n`,
  codeRecentRepos: "Выбор репозитория",
  codeToggleInspector: "Показать или скрыть инспектор",
  codeChangesTab: "Изменения",
  codeFilesTab: "Файлы",
  codeAllChanges: "Все изменения",
  codeFilterFiles: "Поиск файлов...",
  codeAttachContext: "Добавить в контекст задачи",
  codeDiscardFile: "Откатить",
  codeConfirmDiscard: "Откатить файл?",
  codeCancel: "Отмена",
  codeContinueSession: "Продолжить",
  codeContinueHint: "Продолжить предыдущую сессию Tavi Code (--continue)",
  codeWorktree: "Worktree",
  codeWorktreeHint: "Изолировать изменения в отдельном Git worktree (--worktree)",
  playback: {
    title: "Ход задачи", run: "Запуск", checkpoint: "Снимок проекта", prompt: "Задача", result: "Ответ",
    input: "Параметры", output: "Результат", jump: "Перейти к шагу", play: "Смотреть по шагам", pause: "Пауза",
    live: "Выполняется", clear: "Очистить историю этой сессии?", attached: "В контексте",
    complete: "Выполнено", empty: "Вывод не записан", seconds: "с", latest: "К последнему шагу", recent: "Недавние папки",
    draft: "Вставить в запрос", pin: "Прикрепить", unpin: "Открепить", hint: "Выберите файлы для запроса",
  },
  codeClearHistory: "Очистить ленту",
  codeRerun: "Повторить",
  codeDoneBadge: "Готово",
  codeFailedBadge: "Ошибка",
  codeHeroTitle: "Агентская разработка в локальном репозитории",
  codeHeroSubtitle: "Ставьте задачи Tavi Code, прикрепляйте нужные @файлы из инспектора справа и сразу проверяйте каждый изменённый файл в Git Diff.",
  codeStarters: [
    {
      title: "Архитектура",
      desc: "Быстро понять структуру модулей, точки входа и связи в репозитории.",
      prompt: "Изучи структуру этого репозитория и кратко распиши архитектуру, ключевые файлы и поток данных.",
    },
    {
      title: "Проверить diff",
      desc: "Аудит git diff на баги, краевые случаи, гонки и забытые проверки.",
      prompt: "Проверь текущий git diff в репозитории на баги, регрессии и краевые случаи. Предложи конкретные правки.",
    },
    {
      title: "Добавить тесты",
      desc: "Запустить тестовый раннер и добавить покрытие для ключевой логики.",
      prompt: "Найди тестовый раннер в проекте, запусти тесты и добавь недостающие unit-тесты на краевые случаи.",
    },
    {
      title: "Рефакторинг",
      desc: "Упростить сложные функции без изменения внешнего поведения.",
      prompt: "Найди самые перегруженные модули в проекте и предложи минимальный безопасный рефакторинг с проверкой сборки.",
    },
  ],
  codeCopyDiff: "Копировать diff",
  codeOpenFile: "Открыть файл",
  codeNoDiffForFile: "Для этого файла нет текстового diff (бинарный или слишком большой файл).",
  snapshotModeBadge: "Снимок",
  snapshotClean: "Изменений с момента открытия папки нет (режим локального снимка).",
  snapshotResetBaseline: "Обновить базу",
  snapshotInitGit: "Инициализировать Git",
  snapshotLimitedHint:
    "Большая или домашняя папка: отслеживаются только файлы верхнего уровня и @-прикреплённые. Выберите папку проекта для полного ревью.",
  codeNoFolderTitle: "Откройте проект",
  codeNoFolderDesc: "Выберите папку, чтобы работать с кодом, терминалом и изменениями в одном окне.",
  codeSaveArtifact: "Сохранить в Артефакты",
  codeSavedArtifact: "Сохранено в Артефакты",
  codeWorkTrace: "Ход работы",
  codeThinkingLabel: "Мысли",
  codeToolsCount: (n) => {
    const mod10 = n % 10;
    const mod100 = n % 100;
    if (mod10 === 1 && mod100 !== 11) return `${n} инструмент`;
    if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return `${n} инструмента`;
    return `${n} инструментов`;
  },
  codeRawLogLabel: "Журнал",
  codeWorkingStatus: "Выполняет задачу...",
  ovTitle: "Обзор",
  ovBack: "Обзор",
  ovReview: "Ревью",
  ovFiles: "Файлы",
  ovTerminal: "Терминал",
  ovExtensions: "Расширения",
  ovSkills: "Навыки",
  ovSkillsSearch: "Поиск навыков…",
  ovNoSkills: "Установленные навыки (~/.agents/skills) не найдены.",
  ovUseSkill: "Вставить /skill",
  ovMcpSection: "MCP-серверы",
  ovSubagents: "Субагенты",
  ovSideQuestions: "Боковые вопросы",
  ovBackgroundTasks: "Фоновые задачи",
  ovArtifacts: "Артефакты",
  ovSeeAll: "Показать все",
  ovShowLess: "Свернуть",
  ovNoSubagents: "Активных субагентов нет",
  ovNoSideQuestions: "Боковых вопросов пока нет",
  ovNoBackgroundTasks: "Фоновых задач пока нет",
  ovNoArtifacts: "Артефактов пока нет — сохраните результат запуска или нажмите +, чтобы создать план/заметку.",
  ovLaunchSubagent: "Запустить субагента",
  ovSubagentPlaceholder: "Задача для параллельного субагента (worktree)...",
  ovAskSideQuestion: "Спросить",
  ovSideQuestionPlaceholder: "Быстрый вопрос по коду (не сбивает основную задачу)...",
  ovTerminalPlaceholder: "Команда bash в репозитории (например, git status или pytest)...",
  ovTerminalRun: "Выполнить",
  ovTerminalEmpty: "Введите команду снизу — вывод будет стримиться сюда и сохранится в «Фоновых задачах».",
  ovOpenMcpSettings: "Настроить MCP",
  ovNoMcpConnected: "Нет подключённых MCP-серверов.",
  ovNewNote: "Новая заметка",
  ovNoteTitlePlaceholder: "Заголовок плана или заметки...",
  ovNoteBodyPlaceholder: "Markdown-содержимое...",
  ovSaveNote: "Сохранить заметку",
  ovThinking: "Ход мысли",
  slashMenuLabel: "Команды",
  slashMenuKeysHint: "↑↓ выбор · Tab вставка · Enter выполнить · Esc",
  slashCatPanel: "Панель",
  slashCatAgent: "Агенты и навыки",
  slashCatWorkflow: "AI-воркфлоу",
  slashCatSession: "Сессия и режимы",
  slashTriggerTitle: "Открыть список / команд",

  storeTitle: "Магазин навыков",
  storePlugins: "Плагины",
  storeTopics: "Категории", storeTarget: "Куда установить", storeConfirmRemoval: (name) => `Удалить навык «${name}»?`,
  storeSubtitle: (count, repo) => `GitHub · ${repo} · ${count}`,
  storeFeaturedBadge: "Рекомендуем",
  storeSearchPlaceholder: "Поиск по навыкам и тегам",
  storeAllCategories: "Все темы",
  storeInstalledFilter: "Установленные",
  storeScopeGlobal: "Глобально",
  storeScopeRepo: "В проект",
  storeInstall: "Установить",
  storeInstalling: "Скачивание...",
  storeInstalled: "Установлен",
  storeUpdate: "Обновить",
  storeUninstall: "Удалить",
  storePreview: "Открыть SKILL.md",
  storeLoading: "Загрузка каталога навыков с GitHub…",
  storeLoadError: "Не удалось загрузить каталог навыков",
  storeOffline: "Сохранённая копия · Для установки нужен интернет",
  storeRetry: "Повторить",
  storeEmptyMatch: "По этому запросу нет навыков.",
  storeFilesCount: (n) => `${n} ${ruFilesWord(n)}`,
  storeOpenStore: "Магазин",
  storeRegistryRepoLabel: "GitHub-репозиторий магазина навыков (owner/repo)",
  storePreviewLoading: "Загрузка SKILL.md с GitHub...",
  storePreviewFilesTitle: "Файлы в пакете",
  storeInstalledIn: (scope) => (scope === "repo" ? "В текущем репо (.agents/skills)" : "Глобально (~/.agents/skills)"),

  settingsTitle: "Настройки Tavi Desktop",
  tabAppearance: "Внешний вид",
  tabApi: "API и провайдеры",
  tabMcp: "Локальный MCP",
  tabQuick: "Quick Entry (Niri)",
  languageHeading: "Язык интерфейса",
  languageHint: "Применяется мгновенно ко всем вкладкам и меню.",
  themeHeading: "Цветовая тема",
  reduceMotion: "Уменьшить движение",
  reduceMotionHint: "Отключает анимацию логотипа, карточек и переходов. Системное ограничение действует всегда.",
  themeHint: "Сменить светлую и тёмную тему можно и в верхней панели.",
  themes: {
    "warm-charcoal": { name: "Тёмная", desc: "Угольный фон и абрикосовый акцент" },
    "linear-graphite": { name: "Минеральная", desc: "Нейтральная с мятным акцентом" },
    "warm-paper": { name: "Абрикосовая бумага", desc: "Светлая тема с тёплыми чернилами" },
    system: { name: "Системная", desc: "Как в настройках устройства" },
  },
  apiUrlLabel: "URL шлюза Tavi API",
  apiKeyPathLabel: "Файл локального ключа API (читается только в main-процессе Electron)",
  defaultModelLabel: "Модель по умолчанию",
  defaultEffortLabel: "Уровень Effort по умолчанию",
  saveApiSettings: "Сохранить настройки Tavi API",
  externalApisHeading: "Сторонние API-провайдеры",
  externalApisHint:
    "Добавляйте OpenAI, Anthropic, Google Gemini, OpenRouter, DeepSeek, Groq или любой OpenAI-совместимый шлюз. Ключи хранятся локально в main-процессе (права 0600) и работают сразу в Чате и Коде.",
  externalApisEmpty: "Сторонние провайдеры пока не добавлены. Выберите пресет ниже или заполните форму вручную.",
  externalPresetsLabel: "Быстрый пресет:",
  externalAddTitle: "Добавить сторонний API",
  externalEditTitle: "Редактировать провайдера",
  externalNameLabel: "Название провайдера",
  externalProtocolLabel: "Протокол API",
  externalBaseUrlLabel: "Base URL",
  externalApiKeyLabel: "API-ключ",
  externalApiKeySavedHint: (hint) => `Ключ сохранён (${hint}). Оставьте поле пустым, чтобы не менять его.`,
  externalModelsLabel: "Модели (через запятую или с новой строки)",
  externalModelsHint: "Нажмите «Проверить и загрузить модели» или укажите ID моделей вручную.",
  externalTestBtn: "Проверить и загрузить модели",
  externalTestingBtn: "Проверка...",
  externalTestOk: (ms, count) => `Подключено (${ms} мс) · найдено моделей: ${count}`,
  externalSaveBtn: "Сохранить провайдера",
  externalCancelBtn: "Отмена",
  externalEditBtn: "Изменить",
  externalModelsCount: (n) => `${n} ${n === 1 ? "модель" : n >= 2 && n <= 4 ? "модели" : "моделей"}`,
  externalClearSavedKey: "Удалить сохранённый ключ при сохранении",
  externalKeyStored: "Ключ сохранён",
  externalNoKey: "Без ключа",
  externalUseFetchedModels: "Найдено на сервере (клик — добавить/убрать):",
  externalProtocolNames: {
    "openai-compatible": "OpenAI-compatible",
    anthropic: "Anthropic Messages",
    gemini: "Google Gemini",
  },
  externalProtocolDescs: {
    "openai-compatible": "OpenAI, OpenRouter, DeepSeek, Groq, xAI, LM Studio, vLLM",
    anthropic: "Anthropic (/v1/messages) и совместимые шлюзы",
    gemini: "Google AI Studio / Gemini API (v1beta)",
  },
  closeBtn: "Закрыть",
  mcpConfigPrefix: "Конфиг:",
  reloadAll: "Перезагрузить все",
  noMcpServers: "Локальные stdio MCP-серверы пока не добавлены. Используется стандартный формат mcpServers JSON.",
  mcpToolsCount: (n) => `${n} ${ruToolsWord(n)}`,
  enable: "Включить",
  disable: "Выключить",
  addMcpTitle: "Добавить локальный stdio MCP-сервер",
  mcpNamePlaceholder: "Имя (например, filesystem)",
  mcpCmdPlaceholder: "Команда (например, npx или python3)",
  mcpArgsPlaceholder: "Аргументы через пробел (например, -y @modelcontextprotocol/server-filesystem ~/projects)",
  addAndConnect: "Добавить и подключить",
  quickEntryIntro: "Композиторы Wayland ограничивают глобальный перехват клавиш приложениями. Привяжите хоткей в Niri для мгновенного вызова Quick Entry:",
  quickEntryHint: "Нажмите Enter в Quick Entry, чтобы сразу открыть запрос в новом чате, или Esc чтобы скрыть окно.",

  quickPlaceholder: "Спросите Tavi о чём угодно…",
  quickFooterHint: "Enter — отправить · Esc — закрыть",
  quickOpenAction: "Открыть в Tavi Desktop",

  tabCompare: "Арена",
  tabModels: "Модели",
  map: {
    title: "Карта чата", branch: "Ветки", point: "Шаг", current: "Текущая ветка",
    center: "К текущему сообщению", jump: "К сообщению", fresh: "Начало ветки",
    question: "Вы", response: "Ответ", zoomIn: "Приблизить", zoomOut: "Отдалить",
    tip: "Выберите ответ, чтобы продолжить разговор в новой ветке.",
  },
  branchBadge: "Ветка",
  forkFromHere: "Ответвить",
  forkFromHereHint: "Создать новую ветку чата с этого сообщения",
  ragSourcesCount: (n) => `Источники RAG (${n})`,
  ragEnabledBadge: "RAG (BM25): вкл",
  ragDisabledBadge: "RAG: выкл",
  indexLocalFolder: "Папка (RAG)",
  ragFolderImported: (added, skipped) => `Проиндексировано: ${added} (пропущено: ${skipped})`,
  ragTestPlaceholder: "Проверить поиск по базе знаний проекта (BM25)...",
  ragTestButton: "Найти",
  modelsTitle: "Модели",
  modelsSubtitle: "Локальные GGUF и каталог Aperfold. Загрузки проверяются по SHA-256.",
  library: {
    all: "Все", installed: "На устройстве", transfers: "Загрузки", empty: "В этом разделе пока нет моделей.",
    estimates: "Оценка из каталога", details: "Параметры", requirements: "Требования", noData: "Нет данных",
    command: "Скопировать команду", copyFailed: "Не удалось скопировать",
    updateAvailable: "Есть обновление", installUpdate: "Скачать новую версию",
    previousLabel: "Предыдущий выпуск", previousRelease: "Установлена предыдущая версия. Новая сохранится рядом с ней.",
  },
  gpuUnavailable: "Дискретная GPU не обнаружена",
  networkAuditTitle: "Сетевые запросы",
  zeroCloudBadge: "0 байт в облако",
  cloudRequestsCount: (n) => `Облако: ${n} запр.`,
  localRequestsLabel: "Локально",
  registryRequestsLabel: "Реестры",
  cloudRequestsLabel: "Облако",
  inspectLog: "Лог",
  hideLog: "Скрыть",
  clearLog: "Очистить",
  noNetworkEvents: "Исходящих запросов пока нет.",
  modelsFolderLabel: "Папка GGUF",
  changeFolder: "Выбрать папку",
  modelInstalled: "Установлена",
  downloadModel: "Скачать GGUF",
  resumeDownload: "Докачать",
  cancelDownload: "Отмена",
  deleteModel: "Удалить",
  verifyingSha256: "Проверка SHA-256...",
  downloadError: "Ошибка загрузки",
  arena: {
    blind: "Вслепую", blindHint: "При запуске перемешать модели и скрыть их имена и скорость до выбора.",
    reveal: "Раскрыть имена", pick: "Выбрать ответ", chosen: "Ваш выбор", hidden: "Ответ",
    reset: "Новый раунд", swap: "Поменять модели местами", failed: "Не удалось получить ответ",
    paused: "Остановлено", revealHint: "Выберите ответ или раскройте имена без голосования.",
  },
  compareTitle: "Арена",
  compareSubtitle: "Один запрос, две модели. Лучший ответ можно продолжить в чате.",
  compareModeSequential: "По очереди", compareModeParallel: "Параллельно",
  compareQueued: "В очереди", compareQueuedHint: "Следующая модель запустится, когда освободится GPU.",
  compareEmptySlot: "Здесь появится ответ",
  comparePlaceholder: "Задайте обеим моделям один вопрос…",
  runCompare: "Сравнить",
  continueWithWinner: "Продолжить в чате",

  agentsMdLabel: "AGENTS.md",
  agentsMdLoaded: "Память проекта активна",
  agentsMdMissing: "Создать AGENTS.md",
  agentsMdEditorTitle: "Память проекта — AGENTS.md",
  agentsMdRepoTab: "Репозиторий (AGENTS.md)",
  agentsMdGlobalTab: "Глобально (~/.config/tavi/AGENTS.md)",
  agentsMdGenerateBtn: "Сгенерировать (/init)",
  agentsMdSaveBtn: "Сохранить",
  agentsMdSavedNotice: "Сохранено",
  agentsMdHint: "Инструкции из AGENTS.md автоматически подмешиваются в новые запуски Tavi Code.",
  permissionModeLabel: "Режим доступа",
  permissionLabels: {
    "read-only": "Только чтение",
    "workspace-write": "Запись в проект",
    "full-auto": "Полный автомат",
  },
  permissionDescriptions: {
    "read-only": "Планирование. Desktop отключает консоль. Процесс CLI работает с правами пользователя.",
    "workspace-write": "Правки проекта с подтверждением команд в консоли. CLI имеет права пользователя.",
    "full-auto": "Автономный запуск. CLI имеет доступ к файлам и сети с правами пользователя.",
  },
  homeFullAutoBadge: "Домашняя папка",
  undoCheckpointBtn: "Откатить",
  undoIncomplete: "Неполный снимок. Откат недоступен",
  undoRolledBackBadge: "Откат выполнен",
  undoRunningLabel: "Откат...",
  contextUsageTitle: (used, limit, pct) => `Контекст: ${used} / ${limit} (${pct}%) — нажмите для /status`,
  compactingNow: "Сжатие контекста...",
  compactDoneToast: (count, before, after) => `Сжато сообщений: ${count} (${before} → ${after} токенов)`,
  compactNothingToDo: "В диалоге пока слишком мало сообщений для сжатия (нужно минимум 3).",
  diffScopeUncommitted: "Незакоммиченные",
  diffScopeBasePrefix: "База",
  diffAddComment: "Комментарий к строке",
  diffCommentPlaceholder: "Что исправить или проверить на этой строке?",
  diffCommentSave: "Добавить",
  diffQueuedCount: (n) => `${n} ${n === 1 ? "замечание" : n >= 2 && n <= 4 ? "замечания" : "замечаний"}`,
  diffSendCommentsToAgent: "Отправить агенту",
  diffClearComments: "Очистить",
  ovAutomations: "Автоматизации",
  automationsEmpty: "Локальных расписаний пока нет. Создайте фоновую проверку тестов, линтера или ревью по таймеру.",
  automationsCreateTitle: "Новая автоматизация",
  automationsNamePlaceholder: "Название (например, Проверка тестов)",
  automationsPromptPlaceholder: "Промпт для агента или bash-команда...",
  automationsKindAgent: "Агент Tavi Code",
  automationsKindShell: "Shell-команда",
  automationsIntervalLabel: "Интервал",
  automationsAddBtn: "Создать",
  automationsRunNow: "Запустить сейчас",
  automationsNeverRan: "Ещё не запускалась",
  automationsNextRun: (mins) => (mins < 60 ? `каждые ${mins} мин` : `каждые ${Math.round(mins / 60)} ч`),
  automationsLogsTitle: "История запусков",
};

const EN: UiStrings = {
  appName: "Tavi Desktop",
  minimize: "Minimize window",
  shell: {
    showSidebar: "Expand sidebar", hideSidebar: "Collapse sidebar", find: "Search and commands",
    searchPlaceholder: "Find a chat, project, folder or command", go: "Open", navigate: "Select",
    actions: "Commands", nextLight: "Switch to light theme", nextDark: "Switch to dark theme",
    noMatch: "Try a different name or part of a folder path.", recent: "Recent", today: "Today",
    yesterday: "Yesterday", older: "Earlier", cloud: "Cloud", previous: "Back", next: "Forward",
    shortcuts: "Keyboard shortcuts",
  },
  maximize: "Maximize window",
  close: "Close window",

  workspaceNav: "Workspace navigation",
  newChat: "New chat",
  alreadyInNewChat: "Already in an empty new chat",
  newCodeChat: "New code chat",
  alreadyInNewCodeChat: "Already in an empty new code chat",
  tabChat: "Chat",
  tabProjects: "Projects",
  tabCode: "Code",
  tabStore: "Store",
  filterChats: "Filter chats...",
  recentChats: "Recent chats",
  noMatchingChats: "No matching conversations.",
  deleteChat: "Delete chat",
  filterCodeChats: "Filter code chats...",
  recentCodeChats: "Recent code chats",
  noMatchingCodeChats: "No matching code chats.",
  deleteCodeChat: "Delete code chat",
  checkingApi: "Checking Tavi API...",
  apiOnline: "Tavi API · Online",
  apiGatewayBusy: "Gateway up · GPU busy",
  apiOffline: "Tavi API offline",
  refreshStatus: "Refresh status",
  settingsAndMcp: "Settings & MCP",
  mcpUnit: "MCP",

  heroTitle: "What shall we build?",
  heroSubtitle:
    "Local-first reasoning powered by Thread 1, Dabl 1 and Fimno 1 over Tavi API, with live sandboxed Artifacts, Projects, Code Workspace, and stdio MCP tools.",
  starters: [
    {
      title: "Build a widget",
      desc: "Generate a live HTML/SVG widget rendered inside the split-pane sandbox.",
      prompt: "Create an interactive HTML/JS benchmarking calculator comparing latency and tokens/sec as an artifact.",
    },
    {
      title: "Review code",
      desc: "Reason through concurrency, locks, and clean minimal patches with Fimno 1.",
      prompt: "Review how a single-GPU asyncio queue should handle client disconnects during SSE streaming without leaking locks.",
    },
    {
      title: "Map a system",
      desc: "Visualize services, IPC boundaries, and data flows cleanly offline.",
      prompt: "Draw a Mermaid flowchart showing Electron main process, preload bridge, Tavi API gateway, and stdio MCP servers.",
    },
    {
      title: "Write a script",
      desc: "Fast production-ready script with full typing and pytest test cases.",
      prompt: "Write a zero-dependency Python JSONL streaming parser with backpressure and unit tests.",
    },
  ],
  thinkingNow: "Thinking...",
  thoughtFor: (secs) => `Thought for ${secs}s`,
  reasoningTrace: "Reasoning trace",
  toolInput: "Input",
  toolOutput: "Output",
  toolStatus: {
    running: "running",
    done: "done",
    error: "error",
  },
  generating: "Generating response...",
  artifactOpenHint: "Click to open in sandbox",
  copy: "Copy",
  copied: "Copied",

  composerPlaceholder: "Ask Tavi or drop a file…",
  attachFiles: "Attach files or images",
  modelLabel: "Model",
  effortPrefix: "Effort",
  effortLabel: "Reasoning effort",
  megaThinkTitle: "Enable deep MegaThink reasoning",
  projectLabel: "Project context",
  noProject: "No project",
  projectPrefix: "Project",
  stopGeneration: "Stop generation",
  returnToStream: "Go to the chat where Tavi is responding",
  sendMessage: "Send message",
  removeItem: (name) => `Remove ${name}`,

  modelDescriptions: {
    "xallbi-nam": "Based on Qwen4 · window up to 1M tokens",
    "xallmi-lem": "Up to 512K tokens · Q4_K_M · 5.6 GB",
    "xallbi-ion": "Up to 1M tokens · IQ4_XS · 32 GB",
    "xall-auto": "Automatic model selection via Tavi API",
  },
  effortLabels: {
    ultra_low: "Ultra Low",
    low: "Low",
    advanced: "Advanced",
    high: "High",
    mega: "Mega",
    ultra: "Ultra",
    over_ultra: "Over Ultra",
  },
  effortDescriptions: {
    ultra_low: "Instant answer with minimal overhead",
    low: "Light reasoning for quick questions",
    advanced: "Balanced analytical depth",
    high: "Recommended default for coding tasks",
    mega: "Deep step-by-step analysis",
    ultra: "Extended budget for hard problems",
    over_ultra: "Maximum verification depth",
  },

  preview: "Preview",
  code: "Code",
  copySource: "Copy source",
  saveToFile: "Save to file",
  expandPane: "Expand pane",
  restoreWidth: "Restore width",
  closePane: "Close artifact pane",
  deleteArtifact: "Delete artifact",
  artifactVersion: "Artifact version",

  projectsTitle: "Projects",
  projectsSubtitle: "Chats in a project share its instructions and reference files.",
  projectUI: {
    unsaved: "Unsaved", discard: "Discard edits", search: "Search project files", noMatches: "No matches",
    truncated: "Showing the start of the file",
    removeProject: (name) => `Delete “${name}” and its index? Chats will be kept.`,
    removeFile: (name) => `Remove “${name}” from the project? The original file will stay on disk.`,
    dirtyHint: "Save your changes to use them in chat.",
  },
  newProject: "New project",
  noProjectsYet: "No projects yet. Create one to attach persistent instructions and local reference files.",
  noDescription: "No description",
  filesCount: (n) => `${n} ${n === 1 ? "file" : "files"}`,
  startChatInProject: "Start chat in this project",
  saveChanges: "Save changes",
  saved: "Saved",
  deleteProject: "Delete project",
  projectName: "Project name",
  projectDescription: "Description",
  projectSystemPrompt: "Custom system instructions",
  projectFilesHeading: (n) => `Project knowledge files (${n})`,
  attachLocalFiles: "Attach local files",
  noProjectFiles: "No files attached yet. Add specs, READMEs, or source files so every chat stays grounded.",
  selectOrCreateProject: "Select or create a project to edit instructions and attach files.",
  defaultNewProjectName: "New Project",
  defaultNewProjectDesc: "Custom workspace with dedicated instructions and local files.",
  defaultNewProjectPrompt: "Be concise, verify assumptions against attached project files, and highlight edge cases.",

  codeTitle: "Code Workspace",
  changedCount: (n) => `${n} changed`,
  refresh: "Refresh",
  openFolder: "Open folder",
  filesHeading: "Files",
  noFilesVisible: "No files visible.",
  gitStatusAndDiff: "Git Status & Diff",
  filePreview: "File Preview",
  gitDiffTab: "Git Diff",
  fileTab: "File",
  notGitRepo: "Selected folder is not a Git repository.",
  workingTreeClean: (branch) => `Working tree clean on branch ${branch}.`,
  changedFilesLabel: "Changed files:",
  clickFileHint: "Click any file in the explorer to inspect its contents.",
  codeAgentTitle: "Tavi Code Agent",
  running: "Running",
  idle: "Idle",
  codeConsoleReady: "Ready. Select a local repository and run Tavi Code tasks with live diff inspection.\n",
  codePromptPlaceholder: "Describe your task or add an @file…",
  stopAgent: "Stop",
  runCodeAgent: "Run",
  stoppedByUser: "\n[stopped by user]\n",
  processExited: (code) => `\n[process exited with code ${code}]\n`,
  codeRecentRepos: "Switch repository",
  codeToggleInspector: "Toggle inspector panel",
  codeChangesTab: "Changes",
  codeFilesTab: "Files",
  codeAllChanges: "All changes",
  codeFilterFiles: "Filter files...",
  codeAttachContext: "Attach file to task context",
  codeDiscardFile: "Discard",
  codeConfirmDiscard: "Discard changes?",
  codeCancel: "Cancel",
  codeContinueSession: "Continue",
  codeContinueHint: "Continue the previous Tavi Code session (--continue)",
  codeWorktree: "Worktree",
  codeWorktreeHint: "Run isolated in a new Git worktree (--worktree)",
  playback: {
    title: "Task replay", run: "Run", checkpoint: "Workspace checkpoint", prompt: "Task", result: "Answer",
    input: "Input", output: "Output", jump: "Go to step", play: "Play steps", pause: "Pause",
    live: "Running", clear: "Clear this session’s history?", attached: "Context",
    complete: "Done", empty: "No output recorded", seconds: "s", latest: "Follow latest step", recent: "Recent folders",
    draft: "Insert in prompt", pin: "Attach", unpin: "Detach", hint: "Choose files to include in your prompt",
  },
  codeClearHistory: "Clear runs",
  codeRerun: "Rerun",
  codeDoneBadge: "Done",
  codeFailedBadge: "Failed",
  codeHeroTitle: "Agentic coding inside your local repository",
  codeHeroSubtitle: "Delegate tasks to Tavi Code, attach @files from the inspector on the right, and review every per-file Git diff live.",
  codeStarters: [
    {
      title: "Architecture",
      desc: "Inspect modules, entry points, and IPC/API boundaries quickly.",
      prompt: "Analyze this repository structure and summarize its architecture, key modules, and data flow.",
    },
    {
      title: "Review diff",
      desc: "Audit uncommitted changes for bugs, edge cases, and regressions.",
      prompt: "Review the current git diff for bugs, regressions, and edge cases, and propose minimal fixes.",
    },
    {
      title: "Add tests",
      desc: "Execute the test suite and add targeted edge-case coverage.",
      prompt: "Detect the project test runner, run the test suite, and add missing unit tests for edge cases.",
    },
    {
      title: "Refactor",
      desc: "Simplify complex functions while verifying build and tests stay green.",
      prompt: "Identify the most complex module and perform a minimal safe refactor while keeping build and tests green.",
    },
  ],
  codeCopyDiff: "Copy diff",
  codeOpenFile: "Open file",
  codeNoDiffForFile: "No text diff available for this file (binary or too large).",
  snapshotModeBadge: "Snapshot",
  snapshotClean: "No changes since folder opened (local snapshot mode).",
  snapshotResetBaseline: "Accept baseline",
  snapshotInitGit: "Initialize Git",
  snapshotLimitedHint:
    "Broad or home directory detected: tracking top-level & @-attached files only. Open a specific project folder for full recursive review.",
  codeNoFolderTitle: "Open a project",
  codeNoFolderDesc: "Choose a folder to see your files, terminal and changes in one place.",
  codeSaveArtifact: "Save to Artifacts",
  codeSavedArtifact: "Saved to Artifacts",
  codeWorkTrace: "Execution trace",
  codeThinkingLabel: "Thinking",
  codeToolsCount: (n) => (n === 1 ? "1 tool" : `${n} tools`),
  codeRawLogLabel: "Log",
  codeWorkingStatus: "Working on task...",
  ovTitle: "Overview",
  ovBack: "Overview",
  ovReview: "Review",
  ovFiles: "Files",
  ovTerminal: "Terminal",
  ovExtensions: "Extensions",
  ovSkills: "Skills",
  ovSkillsSearch: "Filter skills...",
  ovNoSkills: "No installed skills found in ~/.agents/skills.",
  ovUseSkill: "Insert /skill",
  ovMcpSection: "MCP Servers",
  ovSubagents: "Subagents",
  ovSideQuestions: "Side Questions",
  ovBackgroundTasks: "Background Tasks",
  ovArtifacts: "Artifacts",
  ovSeeAll: "See all",
  ovShowLess: "Show less",
  ovNoSubagents: "No subagents yet",
  ovNoSideQuestions: "No side questions yet",
  ovNoBackgroundTasks: "No background tasks yet",
  ovNoArtifacts: "No artifacts yet — save a run output or click + to create a plan or note.",
  ovLaunchSubagent: "Launch subagent",
  ovSubagentPlaceholder: "Task for a parallel worktree subagent...",
  ovAskSideQuestion: "Ask",
  ovSideQuestionPlaceholder: "Quick side question (won't interrupt main task)...",
  ovTerminalPlaceholder: "Shell command in repo (e.g. git status or pytest)...",
  ovTerminalRun: "Run",
  ovTerminalEmpty: "Run a command below — live output streams here and stays tracked in Background Tasks.",
  ovOpenMcpSettings: "Configure MCP",
  ovNoMcpConnected: "No MCP servers connected.",
  ovNewNote: "New note",
  ovNoteTitlePlaceholder: "Plan or note title...",
  ovNoteBodyPlaceholder: "Markdown content...",
  ovSaveNote: "Save note",
  ovThinking: "Thinking",
  slashMenuLabel: "Commands",
  slashMenuKeysHint: "↑↓ select · Tab fill · Enter run · Esc",
  slashCatPanel: "Panel",
  slashCatAgent: "Agents & Skills",
  slashCatWorkflow: "AI Workflows",
  slashCatSession: "Session & Modes",
  slashTriggerTitle: "Open / slash commands",

  storeTitle: "Skills Store",
  storePlugins: "Plugins",
  storeTopics: "Categories", storeTarget: "Install location", storeConfirmRemoval: (name) => `Remove the “${name}” skill?`,
  storeSubtitle: (count, repo) => `GitHub · ${repo} · ${count}`,
  storeFeaturedBadge: "Recommended Skill",
  storeSearchPlaceholder: "Search skills, tags, and themes...",
  storeAllCategories: "All themes",
  storeInstalledFilter: "Installed",
  storeScopeGlobal: "Global",
  storeScopeRepo: "Repository",
  storeInstall: "Install",
  storeInstalling: "Downloading...",
  storeInstalled: "Installed",
  storeUpdate: "Update",
  storeUninstall: "Remove",
  storePreview: "Preview SKILL.md",
  storeLoading: "Fetching skills catalog from GitHub...",
  storeLoadError: "Failed to load skills catalog",
  storeOffline: "Saved copy · Connect to install",
  storeRetry: "Retry",
  storeEmptyMatch: "No skills match your filter.",
  storeFilesCount: (n) => `${n} ${n === 1 ? "file" : "files"}`,
  storeOpenStore: "Store",
  storeRegistryRepoLabel: "Skills Store GitHub Repository (owner/repo)",
  storePreviewLoading: "Loading SKILL.md from GitHub...",
  storePreviewFilesTitle: "Bundled files",
  storeInstalledIn: (scope) => (scope === "repo" ? "In current repo (.agents/skills)" : "Global (~/.agents/skills)"),

  settingsTitle: "Tavi Desktop Settings",
  tabAppearance: "Appearance",
  tabApi: "API & Providers",
  tabMcp: "Local MCP",
  tabQuick: "Quick Entry (Niri)",
  languageHeading: "Interface language",
  languageHint: "Applies immediately across all tabs and menus.",
  themeHeading: "Color theme",
  reduceMotion: "Reduce motion",
  reduceMotionHint: "Stops logo animations, card motion and transitions. System motion limits always apply.",
  themeHint: "You can also switch between light and dark in the title bar.",
  themes: {
    "warm-charcoal": { name: "Dark", desc: "Charcoal with warm apricot accents" },
    "linear-graphite": { name: "Mineral", desc: "Neutral dark with mint accents" },
    "warm-paper": { name: "Apricot Paper", desc: "Light theme with warm ink" },
    system: { name: "System", desc: "Follow device appearance" },
  },
  apiUrlLabel: "Tavi API Gateway URL",
  apiKeyPathLabel: "Local API Key File (read in Electron main process only)",
  defaultModelLabel: "Default Model",
  defaultEffortLabel: "Default Effort",
  saveApiSettings: "Save Tavi API settings",
  externalApisHeading: "Third-Party API Providers",
  externalApisHint:
    "Connect OpenAI, Anthropic, Google Gemini, OpenRouter, DeepSeek, Groq, or any OpenAI-compatible gateway. Keys stay in the Electron main process (mode 0600) and appear in both Chat and Code.",
  externalApisEmpty: "No third-party providers configured yet. Pick a preset below or enter a custom endpoint.",
  externalPresetsLabel: "Quick preset:",
  externalAddTitle: "Add third-party API",
  externalEditTitle: "Edit provider",
  externalNameLabel: "Provider name",
  externalProtocolLabel: "API Protocol",
  externalBaseUrlLabel: "Base URL",
  externalApiKeyLabel: "API Key",
  externalApiKeySavedHint: (hint) => `Key stored (${hint}). Leave blank to keep the existing key.`,
  externalModelsLabel: "Models (comma or newline separated)",
  externalModelsHint: "Click 'Test & fetch models' or enter model IDs manually.",
  externalTestBtn: "Test & fetch models",
  externalTestingBtn: "Testing...",
  externalTestOk: (ms, count) => `Connected (${ms} ms) · ${count} models discovered`,
  externalSaveBtn: "Save provider",
  externalCancelBtn: "Cancel",
  externalEditBtn: "Edit",
  externalModelsCount: (n) => `${n} ${n === 1 ? "model" : "models"}`,
  externalClearSavedKey: "Clear stored key on save",
  externalKeyStored: "Key stored",
  externalNoKey: "No key",
  externalUseFetchedModels: "Discovered models (click to toggle):",
  externalProtocolNames: {
    "openai-compatible": "OpenAI-compatible",
    anthropic: "Anthropic Messages",
    gemini: "Google Gemini",
  },
  externalProtocolDescs: {
    "openai-compatible": "OpenAI, OpenRouter, DeepSeek, Groq, xAI, LM Studio, vLLM",
    anthropic: "Anthropic (/v1/messages) & compatible gateways",
    gemini: "Google AI Studio / Gemini API (v1beta)",
  },
  closeBtn: "Close",
  mcpConfigPrefix: "Config:",
  reloadAll: "Reload all",
  noMcpServers: "No local stdio MCP servers registered yet. Uses standard mcpServers JSON schema.",
  mcpToolsCount: (n) => `${n} ${n === 1 ? "tool" : "tools"}`,
  enable: "Enable",
  disable: "Disable",
  addMcpTitle: "Add local stdio MCP server",
  mcpNamePlaceholder: "Name (e.g. filesystem)",
  mcpCmdPlaceholder: "Command (e.g. npx or python3)",
  mcpArgsPlaceholder: "Arguments separated by spaces (e.g. -y @modelcontextprotocol/server-filesystem ~/projects)",
  addAndConnect: "Add & connect",
  quickEntryIntro: "Wayland compositors restrict global key grabbing by apps. Bind a native Niri shortcut to summon Quick Entry instantaneously:",
  quickEntryHint: "Press Enter inside Quick Entry to promote your prompt straight into a new streaming Tavi chat, or Esc to hide it.",

  quickPlaceholder: "Ask Tavi anything…",
  quickFooterHint: "Enter to ask · Esc to dismiss",
  quickOpenAction: "Open in Tavi Desktop",

  tabCompare: "Compare",
  tabModels: "Models",
  map: {
    title: "Chat map", branch: "Branches", point: "Step", current: "Current branch",
    center: "Center on current message", jump: "Go to message", fresh: "New branch",
    question: "You", response: "Response", zoomIn: "Zoom in", zoomOut: "Zoom out",
    tip: "Select an answer to continue the conversation in a new branch.",
  },
  branchBadge: "Branch",
  forkFromHere: "Fork",
  forkFromHereHint: "Branch a new chat thread from this message",
  ragSourcesCount: (n) => `RAG Sources (${n})`,
  ragEnabledBadge: "RAG (BM25): On",
  ragDisabledBadge: "RAG: Off",
  indexLocalFolder: "Index Folder",
  ragFolderImported: (added, skipped) => `Indexed ${added} files (${skipped} skipped)`,
  ragTestPlaceholder: "Test BM25 retrieval against project knowledge...",
  ragTestButton: "Search",
  modelsTitle: "Models",
  modelsSubtitle: "Local GGUF files and the Aperfold catalog. Downloads are verified with SHA-256.",
  library: {
    all: "All", installed: "On device", transfers: "Downloads", empty: "No models in this section yet.",
    estimates: "Catalog estimate", details: "Details", requirements: "Requirements", noData: "No data",
    command: "Copy command", copyFailed: "Could not copy",
    updateAvailable: "Update available", installUpdate: "Get latest version",
    previousLabel: "Previous release", previousRelease: "A previous version is installed. The new file will be saved alongside it.",
  },
  gpuUnavailable: "No discrete GPU detected",
  networkAuditTitle: "Network requests",
  zeroCloudBadge: "0 bytes to cloud",
  cloudRequestsCount: (n) => `Cloud: ${n} req`,
  localRequestsLabel: "Local",
  registryRequestsLabel: "Registries",
  cloudRequestsLabel: "Cloud",
  inspectLog: "Inspect log",
  hideLog: "Hide",
  clearLog: "Clear",
  noNetworkEvents: "No outbound requests recorded yet.",
  modelsFolderLabel: "Models folder",
  changeFolder: "Change folder",
  modelInstalled: "Installed",
  downloadModel: "Download GGUF",
  resumeDownload: "Resume",
  cancelDownload: "Cancel",
  deleteModel: "Delete",
  verifyingSha256: "Verifying SHA-256...",
  downloadError: "Download failed",
  arena: {
    blind: "Blind mode", blindHint: "Shuffle the models and hide names and speed until you pick an answer.",
    reveal: "Reveal models", pick: "Pick this answer", chosen: "Your pick", hidden: "Answer",
    reset: "New round", swap: "Swap models", failed: "Could not get a response",
    paused: "Stopped", revealHint: "Pick an answer or reveal the names without voting.",
  },
  compareTitle: "Arena",
  compareSubtitle: "One prompt, two models. Continue with your preferred answer in chat.",
  compareModeSequential: "Sequential", compareModeParallel: "Parallel",
  compareQueued: "Queued", compareQueuedHint: "Waiting for the local GPU to become available.",
  compareEmptySlot: "Answer will appear here",
  comparePlaceholder: "Ask both models the same question…",
  runCompare: "Compare",
  continueWithWinner: "Continue in Chat",

  agentsMdLabel: "AGENTS.md",
  agentsMdLoaded: "Project memory active",
  agentsMdMissing: "Create AGENTS.md",
  agentsMdEditorTitle: "Project Memory — AGENTS.md",
  agentsMdRepoTab: "Workspace (AGENTS.md)",
  agentsMdGlobalTab: "Global (~/.config/tavi/AGENTS.md)",
  agentsMdGenerateBtn: "Generate (/init)",
  agentsMdSaveBtn: "Save",
  agentsMdSavedNotice: "Saved",
  agentsMdHint: "Instructions in AGENTS.md are injected automatically into new Tavi Code sessions.",
  permissionModeLabel: "Permissions",
  permissionLabels: {
    "read-only": "Read-Only",
    "workspace-write": "Workspace-Write",
    "full-auto": "Full-Auto",
  },
  permissionDescriptions: {
    "read-only": "Plan mode. Desktop disables its shell. The CLI runs with your user permissions.",
    "workspace-write": "Workspace edits and shell prompts. The CLI runs with your user permissions.",
    "full-auto": "Autonomous execution. The CLI has your user’s file and network access.",
  },
  homeFullAutoBadge: "Home folder",
  undoCheckpointBtn: "Undo",
  undoIncomplete: "Incomplete checkpoint. Undo unavailable",
  undoRolledBackBadge: "Rolled back",
  undoRunningLabel: "Rolling back...",
  contextUsageTitle: (used, limit, pct) => `Context: ${used} / ${limit} (${pct}%) — click for /status`,
  compactingNow: "Compacting context...",
  compactDoneToast: (count, before, after) => `Compacted ${count} messages (${before} → ${after} tokens)`,
  compactNothingToDo: "Too few messages to compact yet (at least 3 required).",
  diffScopeUncommitted: "Uncommitted",
  diffScopeBasePrefix: "Base",
  diffAddComment: "Add line review comment",
  diffCommentPlaceholder: "What should the agent fix or check on this line?",
  diffCommentSave: "Add",
  diffQueuedCount: (n) => `${n} ${n === 1 ? "comment" : "comments"}`,
  diffSendCommentsToAgent: "Send to Agent",
  diffClearComments: "Clear",
  ovAutomations: "Automations",
  automationsEmpty: "No local automations yet. Schedule recurring test checks, lints, or agent reviews.",
  automationsCreateTitle: "New automation",
  automationsNamePlaceholder: "Name (e.g. Hourly test check)",
  automationsPromptPlaceholder: "Agent prompt or shell command...",
  automationsKindAgent: "Tavi Code Agent",
  automationsKindShell: "Shell Command",
  automationsIntervalLabel: "Interval",
  automationsAddBtn: "Create",
  automationsRunNow: "Run now",
  automationsNeverRan: "Never ran",
  automationsNextRun: (mins) => (mins < 60 ? `every ${mins}m` : `every ${Math.round(mins / 60)}h`),
  automationsLogsTitle: "Run history",
};

export function getStrings(lang: AppLanguage | undefined): UiStrings {
  return lang === "en" ? EN : RU;
}
