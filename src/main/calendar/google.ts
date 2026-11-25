import { OAuth2Client, CodeChallengeMethod } from "google-auth-library";
import { createServer } from "node:http";
import { randomBytes } from "node:crypto";
import { z } from "zod";
import {
  CalendarEventSchema,
  type CalendarEvent,
} from "../../shared/workspace";

export const GOOGLE_SCOPE =
  "https://www.googleapis.com/auth/calendar.events.readonly";
export class CalendarFailure extends Error {
  constructor(
    public readonly kind:
      | "network"
      | "rate"
      | "auth"
      | "permission"
      | "invalid",
    public readonly retryAt?: number,
  ) {
    super(kind);
  }
}
export interface GoogleCredentials {
  refreshToken: string;
}
export function calendarWindow(now = Date.now()) {
  const start = new Date(now);
  start.setHours(0, 0, 0, 0);
  start.setDate(start.getDate() - 1);
  const end = new Date(now);
  end.setHours(0, 0, 0, 0);
  end.setDate(end.getDate() + 31);
  return { start: start.toISOString(), end: end.toISOString() };
}
const time = z.object({
  date: z.string().optional(),
  dateTime: z.string().optional(),
});
const itemSchema = z.object({
  id: z.string().min(1).max(700),
  status: z.string().optional(),
  summary: z.string().optional(),
  location: z.string().optional(),
  start: time.optional(),
  end: time.optional(),
});
const pageSchema = z.object({
  items: z.array(itemSchema).max(1000).default([]),
  nextPageToken: z.string().max(4096).optional(),
});
function instant(value: z.infer<typeof time>) {
  if (value.date) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value.date))
      throw new CalendarFailure("invalid");
    const [y, m, d] = value.date.split("-").map(Number);
    const date = new Date(y, m - 1, d);
    if (
      date.getFullYear() !== y ||
      date.getMonth() !== m - 1 ||
      date.getDate() !== d
    )
      throw new CalendarFailure("invalid");
    return date.getTime();
  }
  if (!value.dateTime || !/(Z|[+-]\d{2}:\d{2})$/.test(value.dateTime))
    throw new CalendarFailure("invalid");
  const result = Date.parse(value.dateTime);
  if (!Number.isFinite(result)) throw new CalendarFailure("invalid");
  return result;
}
export async function readGoogleEvents(
  token: string,
  sourceId: string,
  signal: AbortSignal,
  fetcher = fetch,
  now = Date.now(),
): Promise<CalendarEvent[]> {
  const range = calendarWindow(now),
    events = new Map<string, CalendarEvent>(),
    pages = new Set<string>();
  let pageToken: string | undefined;
  for (let page = 0; page < 100; page++) {
    const url = new URL(
      "https://www.googleapis.com/calendar/v3/calendars/primary/events",
    );
    Object.entries({
      singleEvents: "true",
      orderBy: "startTime",
      timeMin: range.start,
      timeMax: range.end,
      maxResults: "1000",
      fields: "items(id,status,summary,location,start,end),nextPageToken",
    }).forEach(([key, value]) => url.searchParams.set(key, value));
    if (pageToken) url.searchParams.set("pageToken", pageToken);
    let response: Response;
    try {
      response = await fetcher(url, {
        headers: { Authorization: `Bearer ${token}` },
        redirect: "error",
        signal: AbortSignal.any([signal, AbortSignal.timeout(30000)]),
      });
    } catch {
      throw new CalendarFailure("network");
    }
    if (!response.ok) {
      if (response.status === 429) {
        const value = response.headers.get("retry-after"),
          seconds = Number(value);
        throw new CalendarFailure(
          "rate",
          value && Number.isFinite(seconds)
            ? now + Math.max(60, seconds) * 1000
            : Math.max(now + 60000, Date.parse(value ?? "") || 0),
        );
      }
      throw new CalendarFailure(
        response.status === 401
          ? "auth"
          : response.status === 403
            ? "permission"
            : "network",
      );
    }
    // Stream with a hard byte budget; never buffer an unbounded provider response.
    const reader = response.body?.getReader();
    if (!reader) throw new CalendarFailure("invalid");
    const chunks: Uint8Array[] = [];
    let size = 0;
    try {
      for (;;) {
        const chunk = await reader.read();
        if (chunk.done) break;
        size += chunk.value.length;
        if (size > 2_000_000) throw new CalendarFailure("invalid");
        chunks.push(chunk.value);
      }
    } finally {
      await reader.cancel();
    }
    const parsed = pageSchema.safeParse(
      JSON.parse(Buffer.concat(chunks).toString("utf8")),
    );
    if (!parsed.success) throw new CalendarFailure("invalid");
    for (const item of parsed.data.items) {
      const id = `${sourceId}:${item.id}`;
      if (item.status === "cancelled") {
        events.delete(id);
        continue;
      }
      if (!item.start || !item.end) throw new CalendarFailure("invalid");
      const start = instant(item.start),
        end = instant(item.end);
      if (end <= start || !!item.start.date !== !!item.end.date)
        throw new CalendarFailure("invalid");
      events.set(
        id,
        CalendarEventSchema.parse({
          id,
          title: (item.summary || "Compromisso").slice(0, 1000),
          start,
          end,
          allDay: !!item.start.date,
          ...(item.start.date
            ? { startDate: item.start.date, endDate: item.end.date }
            : {}),
          location: (item.location || "").slice(0, 1000),
        }),
      );
      if (events.size > 1000) throw new CalendarFailure("invalid");
    }
    pageToken = parsed.data.nextPageToken;
    if (!pageToken)
      return [...events.values()].sort((a, b) => a.start - b.start);
    if (pages.has(pageToken)) throw new CalendarFailure("invalid");
    pages.add(pageToken);
  }
  throw new CalendarFailure("invalid");
}

export class GoogleProvider {
  constructor(
    private readonly clientId: string,
    private readonly openBrowser: (url: string) => Promise<void>,
    private readonly desktopClientSecret?: string,
  ) {}
  private client(signal?: AbortSignal) {
    return new OAuth2Client({
      clientId: this.clientId,
      clientSecret: this.desktopClientSecret,
      transporterOptions: { timeout: 30000, retry: false, signal },
    });
  }
  async authorize(signal: AbortSignal): Promise<GoogleCredentials> {
    const client = this.client(signal),
      state = randomBytes(32).toString("base64url"),
      pkce = await client.generateCodeVerifierAsync();
    if (signal.aborted) throw new CalendarFailure("auth");
    const server = createServer();
    try {
      await new Promise<void>((resolve, reject) => {
        server.once("error", reject);
        server.listen(0, "127.0.0.1", resolve);
      });
      const address = server.address();
      if (!address || typeof address === "string")
        throw new CalendarFailure("auth");
      const redirect = `http://127.0.0.1:${address.port}/oauth/calendar`;
      if (signal.aborted) throw new CalendarFailure("auth");
      const code = await new Promise<string>((resolve, reject) => {
        const abort = () => reject(new CalendarFailure("auth"));
        signal.addEventListener("abort", abort, { once: true });
        let consumed = false;
        server.on("request", (req, res) => {
          const url = new URL(req.url ?? "/", redirect);
          if (
            consumed ||
            req.method !== "GET" ||
            url.origin !== new URL(redirect).origin ||
            req.headers.host !== new URL(redirect).host ||
            url.pathname !== "/oauth/calendar" ||
            url.searchParams.getAll("state").length !== 1 ||
            url.searchParams.get("state") !== state
          ) {
            res.writeHead(400).end("Invalid callback");
            return;
          }
          consumed = true;
          signal.removeEventListener("abort", abort);
          res.setHeader("Content-Type", "text/plain; charset=utf-8");
          res.setHeader("Cache-Control", "no-store");
          res.end("Pode fechar esta aba e voltar à Island.");
          const value = url.searchParams.get("code");
          if (
            url.searchParams.has("error") ||
            !value ||
            url.searchParams.getAll("code").length !== 1
          )
            reject(new CalendarFailure("auth"));
          else resolve(value);
        });
        const url = client.generateAuthUrl({
          redirect_uri: redirect,
          access_type: "offline",
          scope: [GOOGLE_SCOPE],
          state,
          code_challenge: pkce.codeChallenge,
          code_challenge_method: CodeChallengeMethod.S256,
        });
        void this.openBrowser(url).catch(abort);
      });
      if (signal.aborted) throw new CalendarFailure("auth");
      const result = await client.getToken({
        code,
        codeVerifier: pkce.codeVerifier,
        redirect_uri: redirect,
      });
      if (!result.tokens.refresh_token) throw new CalendarFailure("auth");
      return { refreshToken: result.tokens.refresh_token };
    } finally {
      server.closeAllConnections();
      server.close();
    }
  }
  async read(
    credentials: GoogleCredentials,
    sourceId: string,
    signal: AbortSignal,
  ) {
    const client = this.client(signal);
    client.setCredentials({ refresh_token: credentials.refreshToken });
    let token: string | null | undefined;
    try {
      token = (await client.getAccessToken()).token;
    } catch (error) {
      const parsed = z
        .object({ response: z.object({ status: z.number() }).optional() })
        .safeParse(error);
      const status = parsed.success ? parsed.data.response?.status : undefined;
      throw new CalendarFailure(
        status === 400 || status === 401 ? "auth" : "network",
      );
    }
    if (signal.aborted || !token) throw new CalendarFailure("auth");
    return readGoogleEvents(token, sourceId, signal);
  }
  async revoke(credentials: GoogleCredentials) {
    await fetch("https://oauth2.googleapis.com/revoke", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ token: credentials.refreshToken }),
      redirect: "error",
      signal: AbortSignal.timeout(10000),
    }).then((response) => {
      if (!response.ok) throw new CalendarFailure("network");
    });
  }
}
