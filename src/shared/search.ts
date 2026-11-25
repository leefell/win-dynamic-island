import { z } from "zod";

export function canonicalShortcut(value: string): string {
  const parts = value.split("+").map((s) => s.trim().toUpperCase());
  const key = parts.pop();
  const modifiers = new Set(parts);
  if (
    !key ||
    !/^[A-Z0-9]$/.test(key) ||
    modifiers.size !== parts.length ||
    !parts.length ||
    parts.some((p) => !["CTRL", "ALT", "SHIFT"].includes(p)) ||
    (!modifiers.has("CTRL") && !modifiers.has("ALT"))
  )
    throw new Error("Use Ctrl ou Alt e uma letra ou número");
  const result = [
    ...(["CTRL", "ALT", "SHIFT"] as const)
      .filter((p) => modifiers.has(p))
      .map((p) => ({ CTRL: "Ctrl", ALT: "Alt", SHIFT: "Shift" })[p]),
    key,
  ].join("+");
  if (
    ["Ctrl+K", "Ctrl+W", "Ctrl+Q", "Ctrl+R", "Ctrl+Alt+L", "Alt+F4"].includes(
      result,
    )
  )
    throw new Error("Combinação reservada");
  return result;
}
export const SearchShortcutSchema = z
  .string()
  .max(60)
  .transform((value, ctx) => {
    try {
      return canonicalShortcut(value);
    } catch {
      ctx.addIssue({ code: "custom", message: "Atalho inválido ou reservado" });
      return z.NEVER;
    }
  });
export interface SearchStatus {
  accelerator: string;
  state: "active" | "unavailable" | "disabled";
}
export interface SearchAPI {
  flushNotes(): Promise<boolean>;
  requestSearch(): Promise<void>;
  closeSearch(restore: boolean): Promise<void>;
  searchStatus(): Promise<SearchStatus>;
  onSearch(callback: (token: string) => void): () => void;
}
