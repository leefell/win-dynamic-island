import { z } from "zod";

export const HubCommandSchema = z.enum([
  "notifications",
  "notifications-request",
  "spotify",
  "spotify-toggle",
  "spotify-next",
  "spotify-previous",
  "spotify-open",
  "clipboard-start",
  "clipboard-stop",
  "clipboard-clear",
  "clipboard-copy",
  "file-remove",
]);
export const NoticesSchema = z
  .object({
    status: z.enum([
      "ready",
      "needs-package",
      "permission",
      "denied",
      "unavailable",
    ]),
    items: z
      .array(
        z
          .object({
            id: z.string().max(200),
            app: z.string().max(1000),
            title: z.string().max(20000),
            body: z.string().max(100000),
            time: z.number().int().nonnegative(),
          })
          .strict(),
      )
      .max(100),
  })
  .strict();
export const MediaSchema = z
  .object({
    status: z.enum(["ready", "inactive", "unsupported", "unavailable"]),
    title: z.string().max(20000).optional(),
    artist: z.string().max(20000).optional(),
    playing: z.boolean().optional(),
    canToggle: z.boolean().optional(),
    canNext: z.boolean().optional(),
    canPrevious: z.boolean().optional(),
  })
  .strict();

export function validateNativeResult(action: string, value: unknown) {
  if (action === "notifications" || action === "notifications-request") {
    const result = NoticesSchema.safeParse(value);
    return result.success
      ? result.data
      : { status: "unavailable" as const, items: [] };
  }
  const result = MediaSchema.safeParse(value);
  // The helper's common failure envelope includes an empty items array.
  if (!result.success) return { status: "unavailable" as const };
  return result.data;
}
