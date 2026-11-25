import { readFile, writeFile, rename, mkdir, stat } from "node:fs/promises";
import { dirname } from "node:path";
import { z } from "zod";
import { CalendarSchema } from "../../shared/workspace";

export const SavedCalendarSchema = z
  .object({
    version: z.literal(1),
    calendar: CalendarSchema,
    credentials: z
      .object({ refreshToken: z.string().min(1).max(16384) })
      .strict(),
  })
  .strict();
export type SavedCalendar = z.infer<typeof SavedCalendarSchema>;
export interface CalendarVault {
  read(): Promise<SavedCalendar | null>;
  write(value: SavedCalendar | null): Promise<void>;
}
export interface Protection {
  available(): boolean;
  encrypt(value: string): Promise<Buffer>;
  decrypt(value: Buffer): Promise<string>;
}
export class ProtectedCalendarVault implements CalendarVault {
  constructor(
    private readonly file: string,
    private readonly protection: Protection,
  ) {}
  async read() {
    try {
      if ((await stat(this.file)).size > 8_000_000)
        throw new Error("Cache protegido acima do limite");
      const raw = await readFile(this.file);
      if (!this.protection.available())
        throw new Error("Proteção do sistema indisponível");
      const value: unknown = JSON.parse(await this.protection.decrypt(raw));
      const parsed = value === null ? null : SavedCalendarSchema.parse(value);
      // Reseal on load so operating-system key rotation is persisted atomically.
      await this.write(parsed);
      return parsed;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
      throw new Error(
        "Não foi possível ler a agenda protegida. Reconecte explicitamente.",
        { cause: error },
      );
    }
  }
  async write(value: SavedCalendar | null) {
    if (!this.protection.available())
      throw new Error(
        "Proteção do sistema indisponível; conexão não foi salva",
      );
    const encrypted = await this.protection.encrypt(
      JSON.stringify(value === null ? null : SavedCalendarSchema.parse(value)),
    );
    await mkdir(dirname(this.file), { recursive: true });
    await writeFile(this.file + ".tmp", encrypted, { mode: 0o600 });
    await rename(this.file + ".tmp", this.file);
  }
}
