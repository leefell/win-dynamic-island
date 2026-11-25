import ICAL from "ical.js";
import { readFile, stat } from "node:fs/promises";
import { basename } from "node:path";
import { CalendarEventSchema, type CalendarEvent } from "../shared/workspace";

export function parseCalendar(text: string, now = Date.now()): CalendarEvent[] {
  if (Buffer.byteLength(text, "utf8") > 2_000_000)
    throw new Error("Calendário deve ter até 2 MB");
  const calendar = new ICAL.Component(ICAL.parse(text));
  if (calendar.name !== "vcalendar")
    throw new Error("Arquivo não é um calendário ICS");
  // Register the timezone definitions delivered with this calendar.
  ICAL.TimezoneService.reset();
  for (const zone of calendar.getAllSubcomponents("vtimezone"))
    ICAL.TimezoneService.register(zone);
  const until = now + 30 * 86400000;
  const since = now - 86400000;
  const results = new Map<string, CalendarEvent>();
  const components = calendar.getAllSubcomponents("vevent");
  if (components.length > 5000)
    throw new Error("Calendário excede 5000 eventos");
  let iterations = 0;
  const checkZone = (component: ICAL.Component) => {
    for (const key of ["dtstart", "dtend", "recurrence-id"]) {
      const id = component.getFirstProperty(key)?.getParameter("tzid");
      if (id && !ICAL.TimezoneService.get(String(id)))
        throw new Error(
          "O ICS precisa incluir VTIMEZONE para seu fuso horário",
        );
    }
  };
  for (const component of components) checkZone(component);
  for (const component of components) {
    const event = new ICAL.Event(component, { strictExceptions: true });
    if (event.isRecurrenceException()) continue;
    if (
      String(component.getFirstPropertyValue("status")).toUpperCase() ===
      "CANCELLED"
    )
      continue;
    const add = (start: ICAL.Time, end: ICAL.Time, item: ICAL.Event) => {
      if (
        String(item.component.getFirstPropertyValue("status")).toUpperCase() ===
        "CANCELLED"
      )
        return;
      const first = start.toJSDate().getTime();
      const last = end.toJSDate().getTime();
      if (!Number.isFinite(first) || !Number.isFinite(last))
        throw new Error("Data inválida no calendário");
      if (last < since || first > until) return;
      const entry = CalendarEventSchema.parse({
        id: `${event.uid}:${first}`,
        title: String(item.summary || "Compromisso").slice(0, 1000),
        start: first,
        end: Math.max(first + 60000, last),
        allDay: start.isDate,
        location: String(item.location || "").slice(0, 1000),
      });
      results.set(entry.id, entry);
      if (results.size > 1000)
        throw new Error("Mais de 1000 compromissos nos próximos 30 dias");
    };
    if (!event.isRecurring()) {
      add(event.startDate, event.endDate, event);
      continue;
    }
    if (
      event.component
        .getAllProperties("rrule")
        .some((p) => /FREQ=(SECONDLY|MINUTELY|HOURLY)/.test(p.toICALString()))
    )
      throw new Error("Recorrências inferiores a um dia não são suportadas");
    const iterator = event.iterator();
    let occurrence: ICAL.Time | null;
    while ((occurrence = iterator.next())) {
      if (++iterations > 20000)
        throw new Error("Recorrência muito extensa; exporte um período menor");
      if (occurrence.toJSDate().getTime() > until) break;
      const detail = event.getOccurrenceDetails(occurrence);
      add(detail.startDate, detail.endDate, detail.item);
    }
  }
  return [...results.values()].sort((a, b) => a.start - b.start);
}

export async function readCalendar(source: string) {
  if (!source.toLowerCase().endsWith(".ics"))
    throw new Error("Selecione um arquivo .ics");
  const info = await stat(source);
  if (!info.isFile() || info.size > 2_000_000)
    throw new Error("Calendário deve ser um arquivo de até 2 MB");
  return {
    source: { kind: "ics" as const, path: source },
    name: basename(source).slice(0, 200),
    events: parseCalendar(await readFile(source, "utf8")),
    updatedAt: Date.now(),
    error: "",
  };
}
