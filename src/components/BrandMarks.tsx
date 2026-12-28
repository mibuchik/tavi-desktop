import { isTaviModel } from "../lib/modelSelection";
import { Bot } from "lucide-react";

// Paths are relative to index.html so they work in the packaged Electron renderer.
export function AperfoldMark({ size }: { size: number }) {
  return <img src="./aperfold.svg" className="aperfold-mark" width={size} height={Math.round(size * 778 / 1184)} alt="" draggable={false} />;
}

export function TaviMark({ size }: { size: number }) {
  return <img src="./tavi.svg" className="tavi-mark" width={size} height={Math.round(size * 957 / 1244)} alt="" draggable={false} />;
}

interface AssistantIdentityProps {
  model: string;
  label: string;
  live?: boolean;
  className?: string;
}

export function AssistantIdentity({ model, label, live, className }: AssistantIdentityProps) {
  const tavi = isTaviModel(model);
  return <>
    <span className="msg-assistant-avatar" data-live={live}>
      {tavi ? <TaviMark size={21} /> : <Bot size={20} aria-hidden />}
    </span>
    <strong className={className}>{tavi ? "Tavi · " : ""}{label}</strong>
  </>;
}
