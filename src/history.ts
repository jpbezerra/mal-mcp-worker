// Change history: every list change is saved to KV before it is made, so it can be undone.
import type { MalClient, FullListStatus, ListEntry, MediaKind } from "./mal.js";

type Action = "update" | "delete" | "undo";

export interface Change {
  id: string;
  at: string;
  action: Action;
  kind: MediaKind;
  media_id: number;
  title: string;
  before: FullListStatus | null; // null: the title was not on the list
  updates?: Record<string, string | number | boolean>;
}

export class History {
  private readonly prefix: string;

  constructor(
    private readonly kv: KVNamespace,
    username: string
  ) {
    this.prefix = `change:${username.toLowerCase()}:`;
  }

  async save(change: Omit<Change, "id" | "at">): Promise<Change> {
    const now = Date.now();
    // Counts down, so KV's alphabetical listing returns the newest first.
    const id = `${9_999_999_999_999 - now}-${crypto.randomUUID().slice(0, 8)}`;
    const saved = { id, at: new Date(now).toISOString(), ...change };
    await this.kv.put(this.prefix + id, JSON.stringify(saved));
    return saved;
  }

  async get(id: string): Promise<Change> {
    const raw = /^\d{13}-[0-9a-f]{8}$/.test(id) ? await this.kv.get(this.prefix + id) : null;
    if (!raw) throw new Error(`Change "${id}" not found. Use mal_list_changes to see valid IDs.`);
    return JSON.parse(raw) as Change;
  }

  async list(limit: number, cursor?: string): Promise<{ changes: Change[]; cursor?: string }> {
    const page = await this.kv.list({ prefix: this.prefix, limit, cursor });
    const raw = await Promise.all(page.keys.map((k) => this.kv.get(k.name)));
    return {
      changes: raw.filter((r) => r !== null).map((r) => JSON.parse(r) as Change),
      cursor: page.list_complete ? undefined : page.cursor,
    };
  }
}

// The only path to a list change. If the current entry can't be read in full or
// saved, this throws before `apply` runs and nothing changes on MAL.
export async function changeEntry<T>(
  mal: MalClient,
  history: History,
  target: { kind: MediaKind; media_id: number; action: Action; updates?: Change["updates"] },
  apply: (current: ListEntry) => Promise<T>
): Promise<{ change: Change; result: T }> {
  let current: ListEntry;
  let change: Change;
  try {
    current = await mal.getListEntry(target.kind, target.media_id);
    if (target.action === "delete" && !current.status) throw new Error("it is not on your list");
    change = await history.save({ ...target, title: current.title, before: current.status });
  } catch (err) {
    throw new Error(`Nothing was changed: could not back up the entry (${err instanceof Error ? err.message : err}).`);
  }
  try {
    return { change, result: await apply(current) };
  } catch (err) {
    throw new Error(`${err instanceof Error ? err.message : err} (backup saved as change ${change.id})`);
  }
}

// Fields as MAL accepts them in an update.
function toUpdates(before: FullListStatus, current: FullListStatus | null): Record<string, string | number | boolean> {
  const { tags, num_episodes_watched, updated_at: _, start_date, finish_date, ...same } = before;
  return {
    ...same,
    tags: tags.join(","),
    ...(num_episodes_watched !== undefined && { num_watched_episodes: num_episodes_watched }),
    // An empty date clears it; only needed if one was set since.
    ...((start_date || current?.start_date) && { start_date: start_date ?? "" }),
    ...((finish_date || current?.finish_date) && { finish_date: finish_date ?? "" }),
  };
}

export async function undoChange(mal: MalClient, history: History, id: string): Promise<string> {
  const target = await history.get(id);
  const { kind, media_id, before, title } = target;
  const { change, result } = await changeEntry(mal, history, { kind, media_id, action: "undo" }, async (current) => {
    if (!before) {
      if (current.status) await mal.deleteFromList(kind, media_id);
      return "It was not on your list before that change, so it is off the list again.";
    }
    await mal.updateListStatus(kind, media_id, toUpdates(before, current.status));
    // Read it back: MAL adjusts some fields on its own.
    const after = (await mal.getListEntry(kind, media_id)).status as Record<string, unknown> | null;
    const wrong = Object.entries(before)
      .filter(([k, v]) => k !== "updated_at" && JSON.stringify(v) !== JSON.stringify(after?.[k]))
      .map(([k, v]) => `${k} (should be ${JSON.stringify(v)})`);
    return wrong.length ? `Restored, but MAL kept different values for: ${wrong.join(", ")}.` : "Restored and verified.";
  });
  return `Undid change ${id} on ${kind} "${title}" (ID: ${media_id}). ${result}\nTo reverse this undo, use change ${change.id}.`;
}

export function formatChange(c: Change): string {
  const b = c.before;
  const before = b
    ? Object.entries(b)
        .filter(([k, v]) => k !== "updated_at" && v !== "" && v !== 0 && v !== false && !(Array.isArray(v) && !v.length))
        .map(([k, v]) => `${k}: ${v}`)
        .join(", ")
    : "not on the list";
  const updates = c.updates && Object.entries(c.updates).map(([k, v]) => `${k}: ${v}`).join(", ");
  return [
    `${c.at} | ${c.action} ${c.kind} "${c.title}" (ID: ${c.media_id}) | Change ID: ${c.id}`,
    updates && `   Requested: ${updates}`,
    `   Before: ${before}`,
  ]
    .filter(Boolean)
    .join("\n");
}
