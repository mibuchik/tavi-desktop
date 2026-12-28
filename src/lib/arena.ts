import type { CompareStreamEvent, MessageMetrics } from "./types";

export interface SlotState {
  status: "idle" | "queued" | "streaming" | "done" | "error" | "stopped";
  routedModel?: string;
  thinking: string;
  content: string;
  error?: string;
  metrics?: MessageMetrics;
}

export const emptySlot: SlotState = { status: "idle", thinking: "", content: "" };

export function busy(slot: SlotState) {
  return slot.status === "queued" || slot.status === "streaming";
}

export function updateSlot(slot: SlotState, event: CompareStreamEvent): SlotState {
  if (!busy(slot)) return slot;
  if (event.type === "queued") return { ...slot, status: "queued" };
  if (event.type === "routed") return { ...slot, status: "streaming", routedModel: event.routedModel };
  if (event.type === "thinking_delta") return { ...slot, status: "streaming", thinking: slot.thinking + (event.delta ?? "") };
  if (event.type === "text_delta") return { ...slot, status: "streaming", content: slot.content + (event.delta ?? "") };
  if (event.type === "done") return { ...slot, status: "done", metrics: event.metrics };
  if (event.type === "error") return { ...slot, status: "error", error: event.error };
  return slot;
}

// The IPC handler can emit "queued" or even a local error before its promise
// resolves. Buffer only during startup, then admit events for this round alone.
export class RoundEvents {
  private waiting: CompareStreamEvent[] | null = null;
  private active?: string;

  constructor(private readonly consume: (event: CompareStreamEvent) => void) {}

  start() {
    this.active = undefined;
    this.waiting = [];
  }

  bind(id: string) {
    this.active = id;
    const early = this.waiting;
    this.waiting = null;
    early?.forEach((item) => this.receive(item));
  }

  receive(event: CompareStreamEvent) {
    if (this.waiting) this.waiting.push(event);
    else if (this.active === event.compareId) this.consume(event);
  }

  stop() {
    this.waiting = null;
    this.active = undefined;
  }
}
