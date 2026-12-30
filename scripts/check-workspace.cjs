// Run after build:renderer. No preload, user profile, remote requests or GPU.
const { app, BrowserWindow } = require("electron");
const { mkdtempSync, rmSync, writeSync } = require("node:fs");
const { tmpdir } = require("node:os");
const { join } = require("node:path");
const assert = require("node:assert/strict");
const profile = mkdtempSync(join(tmpdir(), "tavi-renderer-"));
app.setPath("userData", profile);
app.disableHardwareAcceleration();
app.commandLine.appendSwitch("disable-background-networking");
app.on("quit", () => rmSync(profile, { recursive: true, force: true }));
const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function check(width, height, theme, lang) {
  const win = new BrowserWindow({
    width, height, show: false, frame: false, useContentSize: true,
    webPreferences: {
      partition: "test-" + width, backgroundThrottling: false, sandbox: true,
      contextIsolation: true, nodeIntegration: false, offscreen: true,
    },
  });
  const wc = win.webContents;
  const errors = [];
  wc.session.webRequest.onBeforeRequest((request, callback) => {
    callback({ cancel: !["file:", "about:", "data:", "blob:"].includes(new URL(request.url).protocol) });
  });
  wc.setWindowOpenHandler(() => ({ action: "deny" }));
  wc.on("console-message", (_event, level, message) => {
    if (level >= 3) errors.push(message.slice(0, 300));
  });
  const js = (fn, ...args) => wc.executeJavaScript("(" + fn + ")(..." + JSON.stringify(args) + ")");
  const query = (selector, action, ...args) => wc.executeJavaScript(
    "(" + action + ")(document.querySelector(" + JSON.stringify(selector) + "),..." + JSON.stringify(args) + ")",
  );
  const has = (s) => query(s, (node) => !!node);
  const until = async (fn, message, ms = 3700) => {
    const start = Date.now();
    while (!await fn()) {
      if (Date.now() - start > ms) throw Error(message);
      await delay(35);
    }
  };
  const screen = async (tab, query = {}) => {
    await win.loadFile(join(__dirname, "../dist/index.html"), { query: { tab, theme, lang, ...query } });
    await until(() => has(".app-shell, .quick-shell"), "Renderer unavailable");
    await until(async () => !await has(".stage-loading"), "View did not load");
    await delay(100);
  };
  const click = async (selector) => {
    await until(() => has(selector), "Missing " + selector);
    await query(selector, (node, sel) => {
      if (node.disabled || node.closest("[inert]") || !node.getClientRects().length) throw Error("Inactive " + sel);
      node.focus({ preventScroll: true });
      node.click();
    }, selector);
    await delay(50);
  };
  const input = async (selector, value) => {
    await query(selector, (node, text) => {
      node.focus({ preventScroll: true });
      Object.getOwnPropertyDescriptor(Object.getPrototypeOf(node), "value").set.call(node, text);
      node.dispatchEvent(new Event("input", { bubbles: true }));
    }, value);
    await delay(45);
  };
  const key = async (key, code = key, ctrlKey = false) => {
    await js((key, code, ctrlKey) => document.activeElement.dispatchEvent(
      new KeyboardEvent("keydown", { bubbles: true, cancelable: true, key, code, ctrlKey }),
    ), key, code, ctrlKey);
    await delay(65);
  };
  const text = (selector) => query(selector, (node) => node.innerText);
  const value = (selector) => query(selector, (node) => node.value);
  const visible = (selector) => query(selector, (node) => {
    const rect = node.getBoundingClientRect();
    return rect.height > 0 && rect.width > 0 && rect.top >= 0 &&
      rect.bottom <= innerHeight + 1 && rect.left >= 0 && rect.right <= innerWidth + 1;
  });
  const tab = async (i) => {
    await click(".nav-tab:nth-child(" + i + ")");
    await until(async () => !await has(".stage-loading"), "View " + i + " did not load");
  };
  const note = (message) => writeSync(1, `${width} ${lang} ${theme} ${message}\n`);
  const message = "Рефакторинг · draft <test> 314";
  const editor = ".code-agent-stage textarea";
  const chat = ".chat-column textarea";
  try {
    await screen("code");
    assert.equal(await js(() => window.innerWidth), width);
    assert.equal(await js(() => document.documentElement.lang), lang);
    assert.equal(await js(() => document.documentElement.dataset.theme), theme);
    assert.equal(await js(() => !!window.taviDesktop), false);
    assert.equal(await js(() => document.querySelectorAll(".file-fan button").length), 5);
    const reduced = await js(() => matchMedia("(prefers-reduced-motion: reduce)").matches);
    assert.equal(await query(".file-sheet", (node) => getComputedStyle(node).animationName), reduced ? "none" : "xa-sheet");
    await input(editor, message);
    if (process.argv.includes("--force-prefers-reduced-motion")) {
      assert.ok(await js(() => matchMedia("(prefers-reduced-motion: reduce)").matches));
      assert.equal(await js(() => document.getAnimations().filter((a) => a.playState === "running").length), 0);
    }
    await js(() => {
      document.addEventListener("animationstart", (event) => {
        if (event.animationName === "xa-theme") document.body.dataset.themeTest = "true";
      });
      new MutationObserver((batch) => {
        if (batch.some((change) => Array.from(change.addedNodes).some((el) => el.className === "flying-file"))) {
          document.body.dataset.flightTest = "true";
        }
      }).observe(document.body, { childList: true });
    });
    await click(".file-fan button:nth-child(2)");
    if (reduced) assert.equal(await has(".flying-file"), false);
    else await until(() => has("body[data-flight-test]"), "File did not fly to chip");
    await click(".code-starters button");
    const combined = await value(editor);
    assert.ok(combined.startsWith(message + "\n"));
    assert.ok(await visible(".composer-box .chip button"));
    await click(".composer-box .chip button");
    assert.equal(await has(".file-fan [aria-pressed=true]"), false);
    await click(".file-fan button");
    await tab(1);
    await tab(2);
    assert.equal(await value(editor), combined);
    assert.ok(await has(".file-fan [aria-pressed=true]"));
    await click(".thread-item:not(.active) .thread-item-main");
    assert.equal(await value(editor), "");
    assert.equal(await has(".composer-box .chip"), false);
    await click(".thread-item:first-child .thread-item-main");
    assert.equal(await value(editor), combined);
    assert.ok(await has(".file-fan [aria-pressed=true]"));
    await until(async () => !await has(".flying-file"), "Attachment decoration left behind");
    note("PASS attachments, editable starter and per-session draft");

    await click(".appearance-toggle");
    await until(() => js((prev) => document.documentElement.dataset.theme !== prev, theme), "Theme switch");
    if (!reduced) await until(() => has("body[data-theme-test]"), "Missing theme reveal");
    else assert.equal(await has("body[data-theme-test]"), false);
    await click(".appearance-toggle");
    await until(() => js((prev) => document.documentElement.dataset.theme === prev, theme), "Rapid switch back");
    assert.equal(await value(editor), combined);
    note("PASS file animation cleanup, theme reveal, rapid reversal and reduced motion");

    await screen("code", { codeRunDemo: "1" });
    await input(editor, message);
    const range = ".replay-track input";
    assert.equal(await value(range), "6");
    await input(range, "1");
    assert.match(await text(".replay-content"), /ckpt_demo/);
    await until(() => js(() => {
      const current = document.querySelector(".replay-marks [data-selected=true]");
      const box = current.getBoundingClientRect();
      const cursor = document.querySelector(".replay-marks i").getBoundingClientRect();
      return Math.abs(box.left + box.width / 2 - cursor.left) < 1;
    }), "Timeline and selected step did not line up");
    assert.ok(await visible(".replay-trigger"));
    assert.ok(await query(".code-timeline", (node) => node.clientHeight > 50));
    await input(range, "3");
    assert.ok(await has(".replay article[data-kind=tool]"));
    await click(".replay-jump");
    await until(() => js(() => document.activeElement.matches('[data-tool="demo_tool_2"][open] > summary')), "Tool did not receive focus after jump", 850)
      .catch(async (error) => {
        console.error(await js(() => [document.activeElement.tagName, document.activeElement.className,
          ...Array.from(document.querySelectorAll(".code-turn details"), (el) => [el.className, el.dataset.tool, el.open, el.getBoundingClientRect().y])]));
        throw error;
      });
    assert.ok(await has(".code-trace-details[open]"));
    await click(".replay-controls button:last-child");
    assert.equal(await value(range), "6");
    await click(".replay-play");
    assert.equal(await value(range), "0");
    await until(async () => (await value(range)) === "1", "Playback did not advance");
    await click(".replay-play");
    await key("ArrowRight");
    assert.equal(await value(range), "2");
    await key("Escape");
    assert.equal(await has(".replay-detail"), false);
    assert.equal(await value(editor), message);
    assert.equal(await js(() => document.querySelectorAll(".code-turn").length), 1);
    assert.equal(await js(() => document.querySelectorAll(".composer-box .chip").length), 1);
    if (width <= 1100) {
      await click(".code-topbar-right button:last-child");
      assert.ok(await has(".code-agent-stage[inert]"));
      await key("Escape");
      assert.equal(await has(".ov-panel"), false);
      assert.equal(await value(editor), message);
    }
    note("PASS run replay, play/pause, seek, jump, draft and inspector");

    await screen("chat", { mapDemo: "1" });
    await input(chat, message);
    const scroll = ".chat-messages";
    await until(() => query(scroll, (el) =>
      el.querySelector(".msg-row:last-child .prose")?.textContent &&
      Math.abs(el.scrollHeight - el.clientHeight - el.scrollTop) < 2,
    ), "Fresh chat did not follow the final answer after Markdown layout");
    assert.ok(await query(scroll, (e) => e.scrollHeight > e.clientHeight + 80));
    await query(scroll, (e) => { e.scrollTop = 51; });
    await delay(105);
    await click(".map-trigger");
    assert.equal(await js(() => document.querySelectorAll(".map-stop").length), 10);
    await click(".map-controls button:nth-child(3)");
    assert.equal(await text(".map-controls output"), "120%");
    await click(".map-controls button:nth-child(1)");
    assert.equal(await text(".map-controls output"), "100%");
    await click(".chat-map header button");
    assert.equal(await query(scroll, (el) => el.scrollTop), 51);
    await click(".map-trigger");
    await key("ArrowLeft");
    assert.equal(await js(() => document.activeElement.matches(".map-stop[aria-pressed=true]")), true);
    await key("Home");
    assert.ok(await js(() => document.activeElement.matches(".map-stop[aria-pressed=true]")));
    await key("Enter");
    assert.equal(await js(() => document.activeElement.dataset.message), "wave_4");
    assert.equal(await value(chat), "");
    await click(".map-trigger");
    await click(".map-stop:last-child");
    await click(".chat-map footer .btn-primary");
    assert.equal(await value(chat), message);
    await click(".map-trigger");
    await click(".chat-map footer .btn-secondary");
    await until(async () => (await text(".chat-topbar h1")).includes("(branch)"), "Branch creation");
    await click(".map-trigger");
    assert.equal(await js(() => document.querySelectorAll(".map-stop").length), 11);
    await click(".chat-map header button");
    note("PASS zoom, preserve scroll, keyboard branch jump and fork");

    await key("k", "KeyK", true);
    await input(".command-query input", "Tavi Runtime");
    await key("Enter");
    await until(() => has(".projects-layout"), "Projects not visible after search");
    await click(".project-document button");
    assert.match(await text(".project-preview"), /127\.0\.0\.1/);
    await input("#proj-name", message);
    await tab(5);
    await tab(3);
    assert.equal(await value("#proj-name"), message);
    await click(".project-save");
    assert.equal(await text(".project-folder-name"), message);
    await tab(5);
    await click(".model-expand");
    assert.equal((await text(".model-info-panel code")).length, 64);
    await click(".library-filters button:nth-child(2)");
    assert.equal(await js(() => document.querySelectorAll(".model-line").length), 1);
    await tab(6);
    await input(".store-search-box input", "clean-code-engineer");
    await click(".store-open");
    await until(() => has(".store-preview-scroll .prose"), "Skill preview");
    await key("Escape");
    assert.equal(await has(".store-preview-pane"), false);
    assert.ok(await js(() => document.activeElement.matches(".store-open")));
    note("PASS commands, projects, library and skill preview");

    await tab(4);
    await click(".arena-blind");
    await input(".compare-composer textarea", message);
    await click(".compare-composer .btn-primary");
    await until(() => has(".compare-col-foot button:enabled"), "Blind answers");
    assert.equal(await has(".arena-metrics"), false);
    assert.doesNotMatch(await text(".compare-grid"), /Thread 1|Dabl 1|Fimno 1/);
    await tab(3);
    await tab(4);
    await click('[data-side="b"] .compare-col-foot button');
    assert.ok(await has(".arena-winner"));
    const winner = await text('[data-side="b"] .prose');
    assert.ok(await has(".arena-metrics"));
    await click('[data-side="b"] .compare-col-foot button');
    assert.equal(await text(".msg-user-bubble"), message);
    assert.equal(await text(".chat-messages .prose"), winner);
    note("PASS blinded round, tab switch, reveal, continue in chat");

    await click(".sidebar-settings-btn");
    await click('.motion-setting input');
    assert.ok(await js(() => document.documentElement.hasAttribute("data-reduce-motion")));
    await click(".theme-grid button:nth-child(" + (theme === "warm-paper" ? 1 : 2) + ")");
    assert.equal(await js(() => document.documentElement.dataset.theme), theme === "warm-paper" ? "warm-charcoal" : "warm-paper");
    await click(".dialog-tabs button");
    await key("ArrowRight");
    assert.equal(await js(() => document.activeElement.getAttribute("aria-selected")), "true");
    await click(".settings-dialog .dialog-head button");
    await click(".new-chat-btn");
    await input(chat, message);
    assert.equal(await js(() => document.getAnimations().filter((a) => a.playState === "running").length), 0);
    await key("b", "KeyB", true);
    assert.ok(await has('.app-shell[data-compact="true"]'));
    assert.deepEqual(errors, []);
    note("PASS settings, disabled motion, keyboard navigation and renderer errors");

    await screen("code");
    await input(editor, message);
    await click(".file-fan button:nth-child(2)");
    await tab(1);
    await input(chat, message);
    const store = async (source) => {
      await tab(6);
      await click(".plugin-sections button:nth-child(2)");
      await click(".plugin-filters > button:nth-child(" + source + ")");
      await until(() => has(".plugin-card"), "Demo catalog failed to load");
    };
    await store(2);
    await input(".plugin-filters input", "commit");
    assert.equal(await js(() => document.querySelectorAll(".plugin-card").length), 1);
    await click(".plugin-card");
    await until(() => has(".plugin-install"), "Install unavailable");
    assert.ok(await visible(".plugin-install"));
    const label = await text(".plugin-template code");
    assert.equal(label, "/claude-commit-commands:commit");
    assert.equal(await has(".plugin-targets"), false);
    await key("Escape");
    assert.ok(await js(() => document.activeElement.matches(".plugin-card")));
    await click(".plugin-card");
    await click(".plugin-install");
    assert.ok(await has(".plugin-status[data-active=false]"));
    assert.equal(await has(".plugin-targets"), false);
    await click(".plugin-preview .btn-primary:not(.plugin-install)");
    assert.ok(await has(".plugin-status[data-active=true]"));
    await click(".plugin-targets button:first-of-type");
    await until(() => has(chat), "Return to chat with command");
    assert.equal(await value(chat), label + " " + message);
    await store(3);
    await click(".plugin-card");
    await click(".plugin-targets button:last-of-type");
    await until(() => has(editor), "Return to code with command");
    assert.equal(await value(editor), label + " " + message);
    assert.equal(await js(() => document.querySelectorAll(".composer-box .chip").length), 1);
    assert.equal(await has(".code-turn"), false);
    await store(3);
    await click(".plugin-card");
    await click(".plugin-actions .btn-secondary");
    assert.equal(await has(".plugin-targets"), false);
    await click(".plugin-remove");
    await until(async () => !await has(".plugin-card"), "Plugin removal");
    await click(".plugin-filters > button:first-child");
    await click(".plugin-card");
    assert.match(await text(".plugin-template code"), /^\/skill openai-/);
    await key("Escape");
    await click(".plugin-sections button:first-child");
    assert.ok(await has(".store-open"));
    assert.deepEqual(errors, []);
    note("PASS plugin review, explicit enable, draft insert, attachment, disable and remove");

    await screen("code");
    await click(".file-fan button");
    await input(editor, "/plugins");
    await key("Enter");
    await until(() => has(".plugin-card"), "Code plugin shortcut failed");
    await tab(2);
    assert.equal(await value(editor), "");
    assert.ok(await has(".file-fan [aria-pressed=true]"));
    await tab(1);
    await js(() => {
      const files = new DataTransfer();
      files.items.add(new File(["draft"], "attachment.txt", { type: "text/plain" }));
      document.querySelector(".chat-column .composer-box").dispatchEvent(
        new DragEvent("drop", { bubbles: true, cancelable: true, dataTransfer: files }),
      );
    });
    const file = '.composer-box [title="attachment.txt"]';
    await until(() => has(file), "Drop failed");
    await input(chat, "/plugins");
    await key("Enter");
    await until(() => has(".plugin-card"), "Chat plugin shortcut failed");
    await tab(1);
    assert.equal(await value(chat), "");
    assert.ok(await has(file));
    await input(chat, "/store");
    await key("Enter");
    await until(() => has(".store-open"), "Skill store shortcut failed");
    assert.equal(await has(".plugin-card"), false);
    await tab(1);
    assert.ok(await has(file));
    assert.deepEqual(errors, []);
    note("PASS /plugins in Chat and Code, /store for skills, preserve attachments");

    await screen("code");
    const checkModel = async (view, textarea) => {
      const menu = view + " .composer-controls .select-trigger";
      const label = menu + " .select-trigger-label";
      const change = async (name, expected) => {
        await input(textarea, "/model " + name);
        await key("Enter");
        await until(async () => (await text(label)).includes(expected), "Model switch to " + name);
        assert.equal(await value(textarea), "");
      };
      await change("Dabl 1", "Dabl 1");
      await change("fimno", "Fimno 1");
      await change("NaM", "Thread 1");
      await click(menu);
      const description = ".pop-panel:popover-open .pop-item.active .pop-item-desc";
      await until(() => has(description), "Current model is not marked in menu");
      for (const label of ["Thread 1", "Dabl 1", "Fimno 1"]) {
        assert.ok((await text(".pop-panel:popover-open")).includes(label));
      }
      assert.match(await text(description), lang === "ru" ? /На базе Qwen4.*токенов/ : /Based on Qwen4.*tokens/);
      await js(() => document.querySelector(".pop-panel:popover-open").hidePopover());
    };
    await checkModel(".code-agent-stage", editor);
    assert.equal(await has(".code-turn"), false);
    await tab(1);
    await checkModel(".chat-column", chat);
    assert.deepEqual(errors, []);
    note("PASS public /model labels, legacy aliases and localized model menus in Code and Chat");
  } finally {
    win.destroy();
  }
}

app.on("window-all-closed", () => {});
let completed = false;
app.on("before-quit", () => {
  if (!completed) app.exit(1);
});
const watchdog = setTimeout(() => {
  writeSync(2, "Renderer tests timed out.\n");
  app.exit(1);
}, 90000);
app.whenReady().then(async () => {
  await check(960, 620, "warm-paper", "ru");
  await check(1420, 900, "warm-charcoal", "en");
  completed = true;
  clearTimeout(watchdog);
  writeSync(1, "PASS all workspace scenarios\n");
  app.quit();
}).catch((err) => { console.error(err); app.exit(1); });
