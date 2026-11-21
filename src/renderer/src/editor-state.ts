import type { Note, Settings } from "../../shared/productivity";

/** Only the latest selection may commit after an asynchronous save/read. */
export class NoteSelection {
  private request = 0;
  cancel() {
    this.request++;
  }
  async select(
    id: string,
    currentId: string | null,
    flush: () => Promise<boolean>,
    read: () => Promise<Note[]>,
    apply: (note: Note) => void,
  ) {
    const request = ++this.request;
    if (id === currentId || !(await flush()) || request !== this.request)
      return;
    const notes = await read();
    if (request !== this.request) return;
    const note = notes.find((item) => item.id === id);
    if (note) apply(note);
  }
}

export function mergeSettingsDraft(
  draft: Settings,
  incoming: Settings,
  dirty: ReadonlySet<keyof Settings>,
): Settings {
  return Object.fromEntries(
    Object.entries(incoming).map(([key, value]) => [
      key,
      dirty.has(key as keyof Settings) ? draft[key as keyof Settings] : value,
    ]),
  ) as Settings;
}
