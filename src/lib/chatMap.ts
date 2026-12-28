import type { ChatMessage, ChatThread } from "./types";

export interface ChatStop {
  lane: number;
  row: number;
  question?: ChatMessage;
  answer?: ChatMessage;
  /** A new branch can still end at its copied fork point. */
  forkOnly?: boolean;
}

export interface ChatLane {
  thread: ChatThread;
  from?: ChatStop;
  stops: ChatStop[];
}

// Only connect a branch when its fork point still exists. A parent may be
// deleted, or either side may have compacted its history since the fork.
function connection(parent: ChatThread | undefined, child: ChatThread) {
  if (!parent || parent === child) return;
  const pivot = parent.messages.findIndex((msg) => msg.id === child.forkedFromMessageId);
  if (pivot < 0) return;
  for (let i = 0; i <= pivot; i++) {
    const a = parent.messages[i];
    const b = child.messages[i];
    // The store regenerates IDs, but preserves roles and timestamps.
    if (!b || a.role !== b.role || a.createdAt !== b.createdAt) return;
  }
  return { parent, pivot };
}

export function chatMap(threads: ChatThread[], current: ChatThread): ChatLane[] {
  const byId = new Map(threads.map((t) => [t.id, t]));
  const parentOf = new Map<string, { parent: ChatThread; pivot: number }>();
  const children = new Map<string, ChatThread[]>();
  for (const t of threads) {
    if (!t.forkedFromThreadId) continue;
    const edge = connection(byId.get(t.forkedFromThreadId), t);
    if (!edge) continue;
    parentOf.set(t.id, edge);
    const list = children.get(edge.parent.id) ?? [];
    list.push(t);
    children.set(edge.parent.id, list);
  }

  let root = current;
  const visited = new Set<string>();
  while (!visited.has(root.id)) {
    visited.add(root.id);
    const edge = parentOf.get(root.id);
    if (!edge) break;
    root = edge.parent;
  }
  visited.clear();
  const lanes: ChatLane[] = [];
  const queue: { thread: ChatThread; prefix: ChatStop[] }[] = [{ thread: root, prefix: [] }];
  for (const { thread, prefix } of queue) {
    if (visited.has(thread.id)) continue;
    visited.add(thread.id);
    const lane = lanes.length;
    const stops: ChatStop[] = [];
    const from = prefix.at(-1);
    const messages = thread.messages;
    const positions = prefix.slice();
    let row = (from?.row ?? -1) + 1;
    for (let i = prefix.length; i < messages.length; i++) {
      const msg = messages[i];
      const stop: ChatStop = { row: row++, lane };
      if (msg.role === "user") {
        stop.question = msg;
        if (messages[i + 1]?.role === "assistant") {
          stop.answer = messages[++i];
          positions.push(stop);
        }
      } else {
        stop.answer = msg;
      }
      stops.push(stop);
      positions.push(stop);
    }
    if (!stops.length && from) {
      // Use the IDs in the child, so Jump and Fork still target that chat.
      const last = messages.at(-1);
      const prev = messages.at(-2);
      stops.push({
        lane, row, forkOnly: true,
        question: last?.role === "user" ? last : prev?.role === "user" ? prev : undefined,
        answer: last?.role === "assistant" ? last : undefined,
      });
    }
    if (stops.length) lanes.push({ thread, from, stops });
    const next = children.get(thread.id) ?? [];
    next.sort((a, b) => a.createdAt - b.createdAt || a.id.localeCompare(b.id));
    for (const child of next) {
      if (visited.has(child.id)) continue;
      const edge = parentOf.get(child.id);
      if (edge) queue.push({ thread: child, prefix: positions.slice(0, edge.pivot + 1) });
    }
  }
  return lanes;
}

export function adjacentStop(lanes: ChatLane[], stop: ChatStop, key: string): ChatStop | undefined {
  const lane = lanes[stop.lane];
  const index = lane.stops.indexOf(stop);
  if (key === "Home") return lane.stops[0];
  if (key === "End") return lane.stops.at(-1);
  if (key === "ArrowUp") return lane.stops[index - 1] ?? lane.from ?? stop;
  if (key === "ArrowDown") return lane.stops[index + 1] ?? stop;
  if (key !== "ArrowRight" && key !== "ArrowLeft") return;
  const side = lanes[stop.lane + (key === "ArrowRight" ? 1 : -1)];
  if (!side) return stop;
  return side.stops.find((s) => s.row >= stop.row) ?? side.stops.at(-1);
}
