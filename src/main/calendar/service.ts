import { randomUUID } from "node:crypto";
import {
  emptyCalendar,
  type Calendar,
  type CalendarStatus,
} from "../../shared/workspace";
import { CalendarFailure, type GoogleCredentials } from "./google";
import type { CalendarVault, SavedCalendar } from "./vault";

export interface CalendarProvider {
  authorize(signal: AbortSignal): Promise<GoogleCredentials>;
  read(
    credentials: GoogleCredentials,
    id: string,
    signal: AbortSignal,
  ): Promise<Calendar["events"]>;
  revoke(credentials: GoogleCredentials): Promise<void>;
}
interface Options {
  snapshot(): Calendar;
  publish(calendar: Calendar, valid: () => boolean): Promise<void>;
  readICS(path: string): Promise<Calendar>;
  vault: CalendarVault;
  provider?: CalendarProvider;
  now?: () => number;
}
const messages = {
  network: "Sem conexão; exibindo a última agenda salva.",
  rate: "Limite do Google; aguarde a próxima tentativa.",
  auth: "Reconecte o Google Calendar para renovar a autorização.",
  permission:
    "Acesso à agenda negado. Verifique as permissões ou troque a fonte.",
  invalid:
    "Resposta incompleta, inválida ou acima dos limites; a agenda anterior foi mantida.",
};
export class CalendarService {
  private generation = 0;
  private controller = new AbortController();
  private auth?: AbortController;
  private pending?: SavedCalendar;
  private saved: SavedCalendar | null = null;
  private loading?: Promise<void>;
  private commits: Promise<unknown> = Promise.resolve();
  private failures = 0;
  private stopped = false;
  private status: CalendarStatus;
  private now: () => number;
  constructor(private readonly options: Options) {
    this.now = options.now ?? Date.now;
    this.status = {
      googleAvailable: !!options.provider,
      connecting: false,
      pending: false,
      message: "",
      nextAttemptAt: null,
    };
  }
  getStatus(): CalendarStatus {
    return { ...this.status };
  }
  private serial<T>(job: () => Promise<T>) {
    const next = this.commits.then(job);
    this.commits = next.catch(() => {});
    return next;
  }
  private invalidate() {
    this.generation++;
    this.controller.abort();
    this.controller = new AbortController();
    this.cancelConnect();
  }
  private valid(generation: number) {
    return !this.stopped && generation === this.generation;
  }
  async start() {
    const generation = this.generation;
    if (this.options.snapshot().disabled) {
      this.status.message =
        "Conexão desativada; remoção local pendente. Tente desconectar novamente.";
      this.status.nextAttemptAt = Number.MAX_SAFE_INTEGER;
      return;
    }
    const source = this.options.snapshot().source;
    if (source?.kind === "google") {
      try {
        await this.serial(async () => {
          const saved = await this.options.vault.read();
          if (!this.valid(generation)) return;
          if (
            saved?.calendar.source?.kind !== "google" ||
            saved.calendar.source.id !== source.id
          )
            throw new Error();
          this.saved = saved;
          await this.options.publish(saved.calendar, () =>
            this.valid(generation),
          );
        });
      } catch {
        if (this.valid(generation)) {
          this.status.message =
            "Cache protegido indisponível. Reconecte o Google; nenhuma agenda vazia foi confirmada.";
          this.status.nextAttemptAt = Number.MAX_SAFE_INTEGER;
        }
        return;
      }
    }
    await this.refresh();
  }
  cancelConnect() {
    const pending = this.pending;
    this.auth?.abort();
    this.auth = undefined;
    this.pending = undefined;
    this.status.connecting = false;
    this.status.pending = false;
    if (pending) this.discardCandidate(pending.credentials);
    this.status.message = "Tentativa cancelada; a fonte anterior foi mantida.";
  }
  private discardCandidate(credentials: GoogleCredentials) {
    // Google revocation can invalidate every token for the same account/client.
    // Without an identity scope we cannot prove a candidate belongs to another account.
    if (this.options.snapshot().source?.kind !== "google")
      void this.options.provider?.revoke(credentials).catch(() => {});
  }
  async connectGoogle() {
    if (!this.options.provider)
      throw new Error(
        "Google não configurado: o responsável precisa definir ISLAND_GOOGLE_CLIENT_ID",
      );
    if (this.status.connecting) return;
    this.status.connecting = true;
    this.status.message = "Aguardando autorização no navegador…";
    const controller = new AbortController();
    this.auth = controller;
    const timeout = setTimeout(() => controller.abort(), 180000);
    const generation = this.generation;
    try {
      const credentials =
        this.pending?.credentials ??
        (await this.options.provider.authorize(controller.signal));
      if (controller.signal.aborted || !this.valid(generation)) {
        this.discardCandidate(credentials);
        return;
      }
      const candidate: SavedCalendar = this.pending ?? {
        version: 1,
        credentials,
        calendar: {
          ...emptyCalendar(),
          source: { kind: "google", id: randomUUID(), calendarId: "primary" },
          name: "Google · calendário principal",
        },
      };
      this.pending = candidate;
      const source = candidate.calendar.source;
      if (source?.kind !== "google") return;
      candidate.calendar.events = await this.options.provider.read(
        credentials,
        source.id,
        controller.signal,
      );
      candidate.calendar.updatedAt = this.now();
      if (controller.signal.aborted || !this.valid(generation)) return;
      if (
        !(await this.commit(
          candidate.calendar,
          candidate,
          generation,
          () => !controller.signal.aborted,
        ))
      )
        return;
      if (controller.signal.aborted || this.auth !== controller) return;
      this.pending = undefined;
      this.status.pending = false;
      this.status.message = "Conectado ao Google somente para leitura.";
      this.status.nextAttemptAt = null;
    } catch {
      if (this.auth === controller) {
        this.status.pending = !!this.pending && !controller.signal.aborted;
        this.status.message = controller.signal.aborted
          ? "Conexão cancelada ou expirada. A fonte anterior foi mantida."
          : "Não foi possível concluir a conexão. Repetir ou cancelar; a fonte anterior foi mantida.";
      }
    } finally {
      clearTimeout(timeout);
      if (this.auth === controller) {
        this.auth = undefined;
        this.status.connecting = false;
        if (controller.signal.aborted && this.pending) {
          this.discardCandidate(this.pending.credentials);
          this.pending = undefined;
          this.status.pending = false;
        }
      }
    }
  }
  async connectICS(path: string) {
    const generation = this.generation,
      calendar = await this.options.readICS(path);
    if (await this.commit(calendar, null, generation)) {
      this.cancelConnect();
      this.status.nextAttemptAt = null;
      this.status.message = "Arquivo ICS conectado.";
    }
  }
  private async commit(
    calendar: Calendar,
    saved: SavedCalendar | null,
    generation: number,
    extraValid = () => true,
  ) {
    return this.serial(async () => {
      const valid = () => this.valid(generation) && extraValid();
      if (!valid()) return false;
      const previous = this.saved;
      const previousCalendar = this.options.snapshot();
      const previousSource = this.options.snapshot().source;
      const protectedChange = !!saved || !!previous;
      if (protectedChange) await this.options.vault.write(saved);
      if (!valid()) {
        if (protectedChange) await this.options.vault.write(previous);
        return false;
      }
      try {
        await this.options.publish(calendar, valid);
      } catch (error) {
        if (protectedChange) await this.options.vault.write(previous);
        throw error;
      }
      if (!valid()) {
        // A mutator may have passed validation before its asynchronous disk write.
        // Restore both records while the commit queue still excludes disconnect/swap.
        await this.options.publish(previousCalendar, () => true);
        if (protectedChange) await this.options.vault.write(previous);
        return false;
      }
      if (JSON.stringify(calendar.source) !== JSON.stringify(previousSource)) {
        this.generation++;
        this.controller.abort();
        this.controller = new AbortController();
      }
      this.saved = saved;
      // Old grants are best-effort revoked only after the new local snapshot commits.
      if (previous && !saved)
        void this.options.provider?.revoke(previous.credentials).catch(() => {
          this.status.message =
            "Fonte trocada; revogação anterior não confirmada. Gerencie o acesso na conta Google.";
        });
      return true;
    });
  }
  refresh() {
    if (this.loading) return this.loading;
    if (
      this.stopped ||
      this.options.snapshot().disabled ||
      (this.status.nextAttemptAt !== null &&
        this.now() < this.status.nextAttemptAt)
    )
      return Promise.resolve();
    const generation = this.generation,
      signal = this.controller.signal,
      source = this.options.snapshot().source;
    if (!source) return Promise.resolve();
    this.loading = (async () => {
      try {
        let calendar: Calendar;
        if (source.kind === "ics")
          calendar = await this.options.readICS(source.path);
        else {
          if (!this.saved || !this.options.provider)
            throw new CalendarFailure("auth");
          const events = await this.options.provider.read(
            this.saved.credentials,
            source.id,
            signal,
          );
          calendar = {
            ...this.options.snapshot(),
            events,
            updatedAt: this.now(),
            error: "",
          };
        }
        if (!this.valid(generation)) return;
        if (source.kind === "ics")
          await this.options.publish(calendar, () => this.valid(generation));
        else
          await this.commit(calendar, { ...this.saved!, calendar }, generation);
        this.failures = 0;
        this.status.nextAttemptAt = null;
        this.status.message = "";
      } catch (error) {
        if (!this.valid(generation)) return;
        const kind = error instanceof CalendarFailure ? error.kind : "invalid";
        this.status.message =
          source.kind === "ics"
            ? "Não foi possível atualizar o ICS; última agenda mantida."
            : messages[kind];
        this.status.nextAttemptAt =
          kind === "auth" || kind === "permission"
            ? Number.MAX_SAFE_INTEGER
            : error instanceof CalendarFailure && error.retryAt
              ? error.retryAt
              : this.now() +
                [60000, 120000, 300000, 900000][Math.min(this.failures++, 3)] +
                Math.floor(Math.random() * 10000);
        await this.options.publish(
          { ...this.options.snapshot(), error: this.status.message },
          () => this.valid(generation),
        );
      }
    })().finally(() => {
      this.loading = undefined;
    });
    return this.loading;
  }
  async disconnect() {
    this.invalidate();
    const generation = this.generation;
    this.status.nextAttemptAt = Number.MAX_SAFE_INTEGER;
    const previous = this.saved;
    await this.serial(async () => {
      // Durable tombstone first: an old protected cache cannot reconnect after a failed metadata write.
      try {
        // Persist disablement separately before cleanup, so a failed protected-file
        // replacement cannot re-enable synchronization on the next launch.
        await this.options.publish(
          {
            ...this.options.snapshot(),
            disabled: true,
            error: "Remoção local pendente.",
          },
          () => this.valid(generation),
        );
        if (previous || this.options.snapshot().source?.kind === "google")
          await this.options.vault.write(null);
        this.saved = null;
        await this.options.publish(emptyCalendar(), () =>
          this.valid(generation),
        );
      } catch {
        this.status.message =
          "Conexão desativada; remoção local pendente. Tente desconectar novamente.";
        throw new Error(this.status.message);
      }
    });
    this.status.message = "Conexão e cópia local removidas.";
    if (previous && this.options.provider) {
      try {
        await this.options.provider.revoke(previous.credentials);
      } catch {
        this.status.message =
          "Removida localmente; revogação Google não confirmada. Remova o acesso nas configurações da conta Google.";
      }
    }
  }
  async close() {
    this.stopped = true;
    this.invalidate();
    await this.commits;
  }
}
