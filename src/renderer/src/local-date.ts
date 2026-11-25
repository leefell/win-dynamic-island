export function localDateInput(value?: number | null) {
  if (value == null) return "";
  const date = new Date(value);
  return new Date(date.getTime() - date.getTimezoneOffset() * 60000)
    .toISOString()
    .slice(0, 16);
}
export function dateInputMillis(value: string) {
  if (!value) return null;
  const result = new Date(value).getTime();
  if (!Number.isFinite(result)) throw new Error("Data inválida");
  return result;
}
