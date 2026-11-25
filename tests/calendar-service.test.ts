import { afterEach, expect, it, vi } from "vitest";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  CalendarService,
  type CalendarProvider,
} from "../src/main/calendar/service";
import {
  ProtectedCalendarVault,
  type SavedCalendar,
} from "../src/main/calendar/vault";
import {
  CalendarFailure,
  readGoogleEvents,
  calendarWindow,
} from "../src/main/calendar/google";
import {
  CalendarSchema,
  daySummary,
  emptyCalendar,
  type Calendar,
} from "../src/shared/workspace";
import { defaultData, DataSchema } from "../src/shared/productivity";
import { Storage } from "../src/main/storage";

const id = "00000000-0000-4000-8000-000000000001";
const event = {
  id: "fixture:event",
  title: "Evento fictício",
  start: 100,
  end: 200,
  allDay: false,
  location: "",
};
const remote: Calendar = {
  ...emptyCalendar(),
  source: { kind: "google", id, calendarId: "primary" },
  name: "Google",
  events: [event],
  updatedAt: 50,
};
const directories: string[] = [];
afterEach(async () => {
  await Promise.all(
    directories
      .splice(0)
      .map((path) => rm(path, { recursive: true, force: true })),
  );
});
async function directory() {
  const path = await mkdtemp(join(tmpdir(), "island-calendar-test-"));
  directories.push(path);
  return path;
}
function setup(initial: Calendar = emptyCalendar()) {
  let calendar = structuredClone(initial),
    saved: SavedCalendar | null =
      initial.source?.kind === "google"
        ? {
            version: 1,
            calendar,
            credentials: { refreshToken: "fixture-only" },
          }
        : null;
  const provider: CalendarProvider = {
    authorize: vi.fn(async () => ({ refreshToken: "fixture-new" })),
    read: vi.fn(async () => [event]),
    revoke: vi.fn(async () => {}),
  };
  const vault = {
    read: vi.fn(async () => saved),
    write: vi.fn(async (value: SavedCalendar | null) => {
      saved = structuredClone(value);
    }),
  };
  const publish = vi.fn(async (value: Calendar, valid: () => boolean) => {
    if (valid()) calendar = structuredClone(value);
  });
  const service = new CalendarService({
    snapshot: () => calendar,
    publish,
    vault,
    provider,
    readICS: async (path) => ({
      ...emptyCalendar(),
      source: { kind: "ics", path },
      events: [event],
    }),
    now: () => 1000,
  });
  return {
    service,
    provider,
    vault,
    publish,
    snapshot: () => calendar,
    saved: () => saved,
  };
}
it("migrates the old ICS source while preserving tasks, notes and calendar", () => {
  const data = defaultData();
  data.tasks.push({ id, title: "Preservar", done: false });
  const old = {
    ...data,
    calendar: {
      ...emptyCalendar(),
      source: "C:\\fixture.ics",
      events: [event],
    },
  };
  const parsed = DataSchema.parse(old);
  expect(parsed.tasks).toEqual(data.tasks);
  expect(parsed.calendar.source).toEqual({
    kind: "ics",
    path: "C:\\fixture.ics",
  });
  expect(parsed.calendar.events).toEqual([event]);
});
it("commits protected cache before publishing and rolls back on metadata failure", async () => {
  const h = setup();
  h.publish.mockRejectedValueOnce(new Error("disk full"));
  await h.service.connectGoogle();
  expect(h.snapshot().source).toBeNull();
  expect(h.saved()).toBeNull();
  expect(h.service.getStatus().pending).toBe(true);
  await h.service.connectGoogle();
  expect(h.snapshot().source?.kind).toBe("google");
  expect(h.provider.authorize).toHaveBeenCalledTimes(1);
  expect(JSON.stringify(h.snapshot())).not.toContain("fixture-new");
  await h.service.close();
});
it("preserves the prior ICS when initial Google read fails or the user cancels", async () => {
  const previous = CalendarSchema.parse({
      ...emptyCalendar(),
      source: "old.ics",
      events: [event],
    }),
    h = setup(previous);
  vi.mocked(h.provider.read).mockRejectedValueOnce(
    new CalendarFailure("network"),
  );
  await h.service.connectGoogle();
  expect(h.snapshot()).toEqual(previous);
  expect(h.service.getStatus().pending).toBe(true);
  h.service.cancelConnect();
  expect(h.service.getStatus().pending).toBe(false);
  expect(h.saved()).toBeNull();
  await h.service.close();
});
it("invalidates an in-flight refresh before disconnect and rejects its delayed result", async () => {
  const h = setup(remote);
  await h.service.start();
  let finish!: (events: Calendar["events"]) => void;
  vi.mocked(h.provider.read).mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        finish = resolve;
      }),
  );
  const refresh = h.service.refresh();
  expect(h.service.refresh()).toBe(refresh);
  await h.service.disconnect();
  finish([{ ...event, title: "Late" }]);
  await refresh;
  expect(h.snapshot().source).toBeNull();
  expect(h.saved()).toBeNull();
  await h.service.close();
});
it("does not connect after a late authorization response", async () => {
  const h = setup();
  let finish!: (value: { refreshToken: string }) => void;
  vi.mocked(h.provider.authorize).mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        finish = resolve;
      }),
  );
  const connect = h.service.connectGoogle();
  h.service.cancelConnect();
  finish({ refreshToken: "fixture-late" });
  await connect;
  expect(h.snapshot().source).toBeNull();
  expect(h.vault.write).not.toHaveBeenCalled();
  await h.service.close();
});
it.each(["cancel", "disconnect"])(
  "does not announce a connection after %s during protected write",
  async (action) => {
    const h = setup();
    let release!: () => void;
    h.vault.write.mockImplementationOnce(
      () =>
        new Promise<void>((resolve) => {
          release = resolve;
        }),
    );
    const connect = h.service.connectGoogle();
    await vi.waitFor(() => expect(release).toBeTypeOf("function"));
    const disconnect =
      action === "disconnect"
        ? h.service.disconnect()
        : Promise.resolve(h.service.cancelConnect());
    release();
    await Promise.all([connect, disconnect]);
    expect(h.snapshot().source).toBeNull();
    expect(h.service.getStatus().message).not.toMatch(/Conectado ao Google/);
    expect(h.saved()).toBeNull();
    await h.service.close();
  },
);
it("restores metadata as well as protected cache if cancel happens during publish I/O", async () => {
  const previous = CalendarSchema.parse({
    ...emptyCalendar(),
    source: "original.ics",
    events: [event],
  });
  const h = setup(previous);
  let release!: () => void;
  const original = h.publish.getMockImplementation()!;
  h.publish.mockImplementationOnce(async (value, valid) => {
    await original(value, valid);
    await new Promise<void>((resolve) => {
      release = resolve;
    });
  });
  const connect = h.service.connectGoogle();
  await vi.waitFor(() => expect(release).toBeTypeOf("function"));
  expect(h.snapshot().source?.kind).toBe("google");
  h.service.cancelConnect();
  release();
  await connect;
  expect(h.snapshot()).toEqual(previous);
  expect(h.saved()).toBeNull();
  expect(h.service.getStatus().message).not.toMatch(/Conectado ao Google/);
  await h.service.close();
});
it("honors rate-limit cooldown and retains the last success timestamp and events", async () => {
  const h = setup(remote);
  await h.service.start();
  const before = h.snapshot();
  vi.mocked(h.provider.read).mockRejectedValueOnce(
    new CalendarFailure("rate", 9000),
  );
  await h.service.refresh();
  await h.service.refresh();
  expect(h.service.getStatus().nextAttemptAt).toBe(9000);
  expect(h.snapshot().updatedAt).toBe(before.updatedAt);
  expect(h.snapshot().events).toEqual(before.events);
  expect(h.provider.read).toHaveBeenCalledTimes(2);
  await h.service.close();
});
it("reports incomplete cleanup without claiming a successful removal", async () => {
  const h = setup(remote);
  await h.service.start();
  h.vault.write.mockRejectedValueOnce(new Error("denied"));
  await expect(h.service.disconnect()).rejects.toThrow(/pendente/);
  expect(h.service.getStatus().message).toMatch(/desativada/);
  expect(h.snapshot().disabled).toBe(true);
  await h.service.refresh();
  expect(h.provider.read).toHaveBeenCalledTimes(1);
  const restarted = setup(h.snapshot());
  await restarted.service.start();
  expect(restarted.provider.read).not.toHaveBeenCalled();
  await restarted.service.close();
  await h.service.close();
});
it("fails closed without encryption and persists neither plaintext tokens nor event cache", async () => {
  const path = join(await directory(), "protected.bin");
  const unavailable = new ProtectedCalendarVault(path, {
    available: () => false,
    encrypt: async () => Buffer.alloc(0),
    decrypt: async () => "",
  });
  await expect(
    unavailable.write({
      version: 1,
      calendar: remote,
      credentials: { refreshToken: "fixture-only" },
    }),
  ).rejects.toThrow(/Proteção/);
  const file = join(await directory(), "data.json"),
    storage = new Storage(file);
  await storage.load();
  await storage.transact((data) => {
    data.calendar = remote;
  });
  expect(storage.snapshot().calendar.events).toHaveLength(1);
  expect(JSON.parse(await readFile(file, "utf8")).calendar.events).toEqual([]);
});
function response(items: unknown[], nextPageToken?: string) {
  return new Response(JSON.stringify({ items, nextPageToken }));
}
const googleEvent = {
  id: "instance-1",
  summary: "Fictício",
  start: { date: "2026-11-17" },
  end: { date: "2026-11-19" },
};
it("reads all pages, handles cancellations and preserves civil all-day dates", async () => {
  const fetcher = vi
    .fn()
    .mockResolvedValueOnce(response([googleEvent], "next"))
    .mockResolvedValueOnce(
      response([{ id: "cancelled", status: "cancelled" }]),
    );
  const events = await readGoogleEvents(
    "fixture-token",
    id,
    new AbortController().signal,
    fetcher,
  );
  expect(events).toHaveLength(1);
  expect(new Date(events[0].start).getDate()).toBe(17);
  expect(new Date(events[0].end).getDate()).toBe(19);
  expect(events[0].allDay).toBe(true);
  const url = new URL(String(fetcher.mock.calls[1][0]));
  expect(url.origin).toBe("https://www.googleapis.com");
  expect(url.searchParams.get("pageToken")).toBe("next");
});
it("rejects partial pages, repeated tokens, too many events and remote redirections", async () => {
  const signal = new AbortController().signal;
  await expect(
    readGoogleEvents(
      "fixture",
      id,
      signal,
      vi.fn().mockResolvedValue(response([googleEvent], "same")),
    ),
  ).rejects.toThrow();
  await expect(
    readGoogleEvents(
      "fixture",
      id,
      signal,
      vi.fn().mockResolvedValue(new Response("{}", { status: 302 })),
    ),
  ).rejects.toThrow();
  await expect(
    readGoogleEvents(
      "fixture",
      id,
      signal,
      vi.fn().mockResolvedValue(
        response(
          Array.from({ length: 1001 }, (_, i) => ({
            ...googleEvent,
            id: String(i),
          })),
        ),
      ),
    ),
  ).rejects.toThrow();
  await expect(
    readGoogleEvents(
      "fixture",
      id,
      signal,
      vi.fn().mockResolvedValue(response([{ ...googleEvent, end: {} }])),
    ),
  ).rejects.toThrow();
});
it("bounds the window by local midnights rather than fixed elapsed hours", () => {
  const now = new Date(2026, 10, 17, 13).getTime(),
    range = calendarWindow(now);
  expect(new Date(range.start).getDate()).toBe(16);
  expect(new Date(range.start).getHours()).toBe(0);
  expect(new Date(range.end).getDate()).toBe(18);
  expect(new Date(range.end).getMonth()).toBe(11);
});
it("reinterprets civil all-day dates locally even when cached timestamps belong to an earlier timezone", () => {
  const data = defaultData();
  data.calendar.events = [
    {
      ...event,
      start: 0,
      end: 1000,
      allDay: true,
      startDate: "2026-11-17",
      endDate: "2026-11-19",
    },
  ];
  const now = new Date(2026, 10, 18, 12).getTime(),
    summary = daySummary(data, now);
  expect(summary.todayEvents).toHaveLength(1);
  expect(new Date(summary.upcoming[0].start).getDate()).toBe(17);
  expect(new Date(summary.upcoming[0].end).getHours()).toBe(0);
});
