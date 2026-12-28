import { StrictMode, useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { QuickEntry } from "./components/QuickEntry";
import { getStrings } from "./lib/i18n";
import type { QuickAppearance, QuickEntryBridge } from "./lib/types";
import "./styles/tokens.css";
import "./styles/workspace.css";
import "./styles/conversation.css";
import "./styles/chat-map.css";
import "./styles/code-workspace.css";
import "./styles/replay.css";
import "./styles/arena.css";
import "./styles/library.css";
import "./styles/projects.css";
import "./styles/store.css";
import "./styles/settings.css";
import "./styles/motion.css";
import "./styles/choreography.css";
import { applyAppearance } from "./lib/workspace";

function QuickWindow({ bridge }: { bridge: QuickEntryBridge }) {
  const [appearance, setAppearance] = useState<QuickAppearance>();
  useEffect(() => {
    let mounted = true;
    const refresh = () => void bridge.getAppearance().then((settings) => {
      if (!mounted) return;
      applyAppearance(settings);
      setAppearance(settings);
    });
    refresh();
    // Electron keeps this window alive between activations.
    window.addEventListener("focus", refresh);
    return () => { mounted = false; window.removeEventListener("focus", refresh); };
  }, [bridge]);
  if (!appearance) return null;
  return (
    <QuickEntry
      t={getStrings(appearance.language)}
      defaultModel={appearance.defaultModel}
      defaultEffort={appearance.defaultEffort}
      onPromote={(payload) => void bridge.submit(payload)}
      onClose={() => void bridge.close()}
    />
  );
}

async function mount(rootEl: HTMLElement) {
  const root = createRoot(rootEl);
  if (window.taviQuick) {
    root.render(<StrictMode><QuickWindow bridge={window.taviQuick} /></StrictMode>);
  } else {
    // Quick Entry never needs the full shell. Desktop does not load demo data.
    const { App } = await import("./App");
    const bridge = window.taviDesktop ?? (await import("./lib/demoBridge")).createBrowserDemoBridge();
    root.render(<StrictMode><App bridge={bridge} /></StrictMode>);
  }
}

const rootEl = document.getElementById("root");
if (rootEl) {
  void mount(rootEl).catch((error) => {
    console.error("Could not load Tavi Desktop", error);
    rootEl.textContent = navigator.language.startsWith("ru")
      ? "Не удалось загрузить Tavi Desktop. Попробуйте перезапустить приложение."
      : "Could not load Tavi Desktop. Try restarting the application.";
  });
}
