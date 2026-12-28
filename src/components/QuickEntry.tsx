import { ArrowUp, X } from "lucide-react";
import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import type { UiStrings } from "../lib/i18n";
import type { EffortLevel } from "../lib/types";
import { buildEffortSelectOptions, buildModelSelectOptions } from "./Composer";
import { SelectMenu } from "./SelectMenu";
import { AperfoldMark } from "./BrandMarks";

interface QuickEntryProps {
  t: UiStrings;
  defaultModel: string;
  defaultEffort: EffortLevel;
  onPromote: (payload: { prompt: string; model: string; effort: EffortLevel }) => void;
  onClose: () => void;
}

export function QuickEntry({ t, defaultModel, defaultEffort, onPromote, onClose }: QuickEntryProps) {
  const [prompt, setPrompt] = useState("");
  const [model, setModel] = useState(defaultModel);
  const [effort, setEffort] = useState<EffortLevel>(defaultEffort);

  const field = useRef<HTMLInputElement>(null);
  useEffect(() => {
    const focus = () => field.current?.focus();
    window.addEventListener("focus", focus);
    return () => window.removeEventListener("focus", focus);
  }, []);
  const modelOptions = buildModelSelectOptions(t);
  const effortOptions = buildEffortSelectOptions(t);

  const submit = () => {
    const clean = prompt.trim();
    if (!clean) return;
    onPromote({ prompt: clean, model, effort });
    setPrompt("");
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.nativeEvent.isComposing) return;
    if (e.key === "Enter") {
      e.preventDefault();
      submit();
    }
  };

  return (
    <div className="quick-shell" onKeyDown={(event) => {
      if (event.key === "Escape" && !event.defaultPrevented && !event.nativeEvent.isComposing && !document.querySelector(":popover-open")) {
        event.preventDefault();
        onClose();
      }
    }}>
      <header><AperfoldMark size={26} /><strong>{t.appName}</strong><span>· Aperfold</span>
        <button type="button" className="btn-ghost" title={t.closeBtn} aria-label={t.closeBtn} onClick={onClose}><X size={15}/></button>
      </header>
      <div className="quick-input-row">
        <input
          ref={field}
          type="text"
          value={prompt}
          onChange={(e) => setPrompt(e.target.value)}
          onKeyDown={handleKeyDown}
          placeholder={t.quickPlaceholder}
          autoFocus
          aria-label={t.quickPlaceholder}
        />
        <button
          type="button"
          className="send-btn"
          onClick={submit}
          disabled={!prompt.trim()}
          aria-label={t.quickOpenAction}
        >
          <ArrowUp size={16} strokeWidth={2.4} />
        </button>
      </div>

      <div className="quick-foot">
        <div style={{ display: "flex", alignItems: "center", gap: 4 }}>
          <SelectMenu
            value={model}
            options={modelOptions}
            onChange={setModel}
            ariaLabel={t.modelLabel}
            placement="up"
          />
          <SelectMenu
            value={effort}
            options={effortOptions}
            onChange={setEffort}
            ariaLabel={t.effortLabel}
            prefix={t.effortPrefix}
            placement="up"
          />
        </div>
        <span>{t.quickFooterHint}</span>
      </div>
    </div>
  );
}
