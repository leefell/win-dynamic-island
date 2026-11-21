import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { Storage } from "../src/main/storage";
let directory: string;
beforeEach(async () => {
  directory = await mkdtemp(join(tmpdir(), "island-storage-test-"));
});
afterEach(async () => {
  await rm(directory, { recursive: true, force: true });
});
describe("Persistência local", () => {
  it("serializa gravações concorrentes sem perder registros e recupera ao reiniciar", async () => {
    const file = join(directory, "data.json");
    const storage = new Storage(file);
    await storage.load();
    await Promise.all(
      Array.from({ length: 10 }, (_, index) =>
        storage.transact((data) => {
          data.tasks.push({
            id: crypto.randomUUID(),
            title: String(index),
            done: false,
          });
        }),
      ),
    );
    const reloaded = new Storage(file);
    await reloaded.load();
    expect(reloaded.snapshot().tasks).toHaveLength(10);
  });
  it("preserva arquivo corrompido antes de iniciar vazio", async () => {
    const file = join(directory, "data.json");
    await writeFile(file, "{broken");
    const storage = new Storage(file);
    expect(await storage.load()).toContain("preservada");
    const backup = (await readdir(directory)).find((name) =>
      name.includes(".invalid-"),
    )!;
    expect(await readFile(join(directory, backup), "utf8")).toBe("{broken");
    expect(storage.snapshot().tasks).toEqual([]);
  });
  it("rejeita schema inválido sem alterar a memória ou o disco", async () => {
    const file = join(directory, "data.json");
    const storage = new Storage(file);
    await storage.load();
    await storage.transact((data) => {
      data.settings.focusMinutes = 35;
    });
    const before = await readFile(file, "utf8");
    await expect(
      storage.transact((data) => {
        data.settings.focusMinutes = -1;
      }),
    ).rejects.toThrow();
    expect(storage.snapshot().settings.focusMinutes).toBe(35);
    expect(await readFile(file, "utf8")).toBe(before);
  });
  it("falha de escrita não publica dados e a fila pode ser usada novamente", async () => {
    const file = join(directory, "nested", "data.json");
    const storage = new Storage(file);
    await storage.load();
    await rm(join(directory, "nested"), { recursive: true });
    await expect(
      storage.transact((data) => {
        data.settings.focusMinutes = 35;
      }),
    ).rejects.toThrow();
    expect(storage.snapshot().settings.focusMinutes).toBe(25);
  });
});
