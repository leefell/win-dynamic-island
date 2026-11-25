import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { BrowserWindow } from "electron";
import { defaultData } from "../src/shared/productivity";
import { Storage } from "../src/main/storage";
import { PRODUCTIVITY as C } from "../src/shared/channels";

const calls = vi.hoisted(() => ({
  service: vi.fn(),
  start: vi.fn(),
  refresh: vi.fn(),
  disconnect: vi.fn(async () => {}),
  close: vi.fn(async () => {}),
  provider: vi.fn(),
  vault: vi.fn(),
  pick: vi.fn(),
  external: vi.fn(),
  path: vi.fn(() => "fixture-user-data"),
  resume: vi.fn(),
  removeResume: vi.fn(),
  readICS: vi.fn(),
  protection: vi.fn(),
}));
vi.mock("electron", () => ({
  app: { getPath: calls.path },
  dialog: { showOpenDialog: calls.pick },
  shell: { openExternal: calls.external },
  safeStorage: {
    isEncryptionAvailable: calls.protection,
    encryptStringAsync: calls.protection,
    decryptStringAsync: calls.protection,
  },
  powerMonitor: { on: calls.resume, removeListener: calls.removeResume },
}));
vi.mock("../src/main/calendar", () => ({ readCalendar: calls.readICS }));
vi.mock("../src/main/calendar/google", () => ({
  GoogleProvider: class {
    constructor() {
      calls.provider();
    }
  },
}));
vi.mock("../src/main/calendar/vault", () => ({
  ProtectedCalendarVault: class {
    constructor() {
      calls.vault();
    }
  },
}));
vi.mock("../src/main/calendar/service", () => ({
  CalendarService: class {
    constructor(options: unknown) {
      calls.service(options);
    }
    start = calls.start;
    refresh = calls.refresh;
    disconnect = calls.disconnect;
    close = calls.close;
  },
}));
import {
  CALENDAR_ENABLED_IN_CURRENT_RELEASE,
  setupWorkspace,
} from "../src/main/workspace";

let folder: string;
beforeEach(async () => {
  vi.clearAllMocks();
  vi.useFakeTimers();
  vi.stubEnv("ISLAND_GOOGLE_CLIENT_ID", "fixture-configured-client");
  vi.stubEnv(
    "ISLAND_GOOGLE_DESKTOP_CLIENT_SECRET",
    "fixture-public-desktop-metadata",
  );
  folder = await mkdtemp(join(tmpdir(), "island-paused-calendar-"));
});
afterEach(async () => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  await rm(folder, { recursive: true, force: true });
});

async function setup(kind: "google" | "ics") {
  const data = defaultData();
  data.calendar.source =
    kind === "google"
      ? {
          kind,
          id: "00000000-0000-4000-8000-000000000001",
          calendarId: "primary",
        }
      : { kind, path: "C:\\fixture.ics" };
  data.calendar.events = [
    {
      id: "fixture",
      title: "Preservado",
      start: 100,
      end: 200,
      allDay: false,
      location: "",
    },
  ];
  const file = join(folder, "data.json"),
    cache = join(folder, "calendar-protected-v1.bin");
  await writeFile(file, JSON.stringify(data));
  await writeFile(
    cache,
    Buffer.from("fixture-encrypted-cache-not-real-credentials"),
  );
  const storage = new Storage(file);
  await storage.load();
  const beforeData = await readFile(file),
    beforeCache = await readFile(cache);
  const handlers = new Map<string, (value: unknown) => unknown>(),
    publish = vi.fn();
  const workspace = setupWorkspace(
    {} as BrowserWindow,
    storage,
    (channel, fn) => handlers.set(channel, fn),
    publish,
  );
  return {
    workspace,
    handlers,
    publish,
    storage,
    data,
    file,
    cache,
    beforeData,
    beforeCache,
  };
}

it.each(["google", "ics"] as const)(
  "preserves saved %s data and cache without starting any calendar work",
  async (kind) => {
    const h = await setup(kind);
    expect(CALENDAR_ENABLED_IN_CURRENT_RELEASE).toBe(false);
    await vi.advanceTimersByTimeAsync(3600000);
    expect(vi.getTimerCount()).toBe(0);
    for (const call of [
      calls.service,
      calls.provider,
      calls.vault,
      calls.start,
      calls.refresh,
      calls.resume,
      calls.protection,
      calls.readICS,
      calls.path,
      calls.pick,
      calls.external,
    ])
      expect(call).not.toHaveBeenCalled();
    expect(h.publish).not.toHaveBeenCalled();
    expect(h.storage.snapshot()).toEqual(h.data);
    expect(await readFile(h.file)).toEqual(h.beforeData);
    expect(await readFile(h.cache)).toEqual(h.beforeCache);
    await h.workspace.close();
    expect(calls.close).not.toHaveBeenCalled();
  },
);
it("rejects connect and refresh IPC even with configured OAuth, reports pause and keeps cancellation inert", async () => {
  const h = await setup("google");
  for (const provider of [undefined, "ics", "google"])
    expect(() => h.handlers.get(C.calendarConnect)!(provider)).toThrow(
      /adiado/,
    );
  expect(() => h.handlers.get(C.calendarRefresh)!(undefined)).toThrow(/adiado/);
  expect(h.handlers.get(C.calendarStatus)!(undefined)).toEqual({
    googleAvailable: false,
    connecting: false,
    pending: false,
    message: expect.stringContaining("adiado"),
    nextAttemptAt: null,
  });
  expect(h.handlers.get(C.calendarCancel)!(undefined)).toBeUndefined();
  expect(calls.service).not.toHaveBeenCalled();
  expect(calls.provider).not.toHaveBeenCalled();
  expect(h.publish).not.toHaveBeenCalled();
  await h.workspace.close();
});
it("instantiates only provider-free local cleanup for an explicit disconnect, then closes it", async () => {
  const h = await setup("google");
  expect(calls.service).not.toHaveBeenCalled();
  await h.handlers.get(C.calendarDisconnect)!(undefined);
  expect(calls.service).toHaveBeenCalledExactlyOnceWith(
    expect.objectContaining({ provider: undefined }),
  );
  expect(calls.disconnect).toHaveBeenCalledTimes(1);
  expect(calls.close).toHaveBeenCalledTimes(1);
  expect(calls.start).not.toHaveBeenCalled();
  expect(calls.provider).not.toHaveBeenCalled();
  expect(calls.external).not.toHaveBeenCalled();
  expect(calls.refresh).not.toHaveBeenCalled();
  await h.workspace.close();
});
