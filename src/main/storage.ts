import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import { DataSchema, defaultData, type Data } from "../shared/productivity";
export class Storage {
  private data: Data = defaultData();
  private readOnly = false;
  private queue: Promise<unknown> = Promise.resolve();
  constructor(readonly file: string) {}
  async load(): Promise<string | undefined> {
    try {
      await mkdir(dirname(this.file), { recursive: true });
      const raw = await readFile(this.file, "utf8");
      try {
        this.data = DataSchema.parse(JSON.parse(raw));
      } catch {
        const backup = this.file + ".invalid-" + Date.now();
        await rename(this.file, backup);
        return "O arquivo de dados era inválido. Uma cópia foi preservada; iniciamos com dados vazios.";
      }
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") {
        this.readOnly = true;
        console.error(error);
        return "Não foi possível acessar os dados locais. Gravação bloqueada para preservar seus arquivos. Verifique as permissões e reinicie.";
      }
    }
  }
  snapshot(): Data {
    return structuredClone(this.data);
  }
  transact(change: (data: Data) => void): Promise<Data> {
    const job = this.queue.then(async () => {
      if (this.readOnly) throw new Error("Armazenamento indisponível");
      const draft = this.snapshot();
      change(draft);
      const validated = DataSchema.parse(draft);
      // Only publish after the atomic replacement succeeds.
      await writeFile(
        this.file + ".tmp",
        JSON.stringify(
          {
            ...validated,
            calendar:
              validated.calendar.source?.kind === "google"
                ? { ...validated.calendar, events: [] }
                : validated.calendar,
          },
          null,
          2,
        ),
        "utf8",
      );
      await rename(this.file + ".tmp", this.file);
      this.data = validated;
      return this.snapshot();
    });
    this.queue = job.catch(() => {});
    return job;
  }
  settled() {
    return this.queue;
  }
}
