import { canonicalShortcut, type SearchStatus } from "../shared/search";
export class SearchShortcutConflict extends Error {}
export interface ShortcutRegistry {
  register(key: string, callback: () => void): boolean;
  unregister(key: string): void;
}
export class SearchController {
  private active: string | null = null;
  private preference = { enabled: true, accelerator: "Ctrl+Shift+K" };
  private ready = false;
  private pending: string | null = null;
  private serial = Promise.resolve();
  constructor(
    private registry: ShortcutRegistry,
    private activate: () => void,
    private send: (token: string) => void,
  ) {}
  status(): SearchStatus {
    return {
      accelerator: this.preference.accelerator,
      state: !this.preference.enabled
        ? "disabled"
        : this.active
          ? "active"
          : "unavailable",
    };
  }
  start(enabled: boolean, accelerator: string) {
    this.preference = { enabled, accelerator: canonicalShortcut(accelerator) };
    if (
      enabled &&
      this.registry.register(this.preference.accelerator, () => this.open())
    )
      this.active = this.preference.accelerator;
  }
  configure(
    enabled: boolean,
    accelerator: string,
    commit: () => Promise<void>,
  ): Promise<void> {
    const job = this.serial.then(async () => {
      const next = canonicalShortcut(accelerator),
        old = this.active;
      const registered = enabled && next !== old;
      if (registered && !this.registry.register(next, () => this.open()))
        throw new SearchShortcutConflict(
          "Atalho indisponível ou em uso. O anterior foi mantido.",
        );
      try {
        await commit();
      } catch (error) {
        if (registered) this.registry.unregister(next);
        throw error;
      }
      if (old && (!enabled || next !== old)) this.registry.unregister(old);
      this.active = enabled ? next : null;
      this.preference = { enabled, accelerator: next };
    });
    this.serial = job.catch(() => {});
    return job;
  }
  open() {
    this.activate();
    this.pending = crypto.randomUUID();
    this.flush();
  }
  rendererReady() {
    this.ready = true;
    this.flush();
  }
  rendererGone() {
    this.ready = false;
    this.pending = null;
  }
  private flush() {
    if (this.ready && this.pending) {
      const token = this.pending;
      this.pending = null;
      this.send(token);
    }
  }
  close() {
    if (this.active) this.registry.unregister(this.active);
    this.active = null;
    this.rendererGone();
  }
}
