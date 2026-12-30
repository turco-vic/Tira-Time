const TIME_ZONE = "America/Sao_Paulo";

/** Ex.: "qua, 30/12, 20:00", sempre no horário de Brasília. */
export function formatGameDate(date: Date | string): string {
  const parts = new Intl.DateTimeFormat("pt-BR", {
    timeZone: TIME_ZONE,
    weekday: "short",
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(new Date(date));
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? "";
  return `${get("weekday").replace(".", "")}, ${get("day")}/${get("month")}, ${get("hour")}:${get("minute")}`;
}

/** Ex.: "Qua, 30/12 às 20:00". */
export function formatShareDate(date: Date | string): string {
  const [day = "", number, time] = formatGameDate(date).split(", ");
  return `${day.charAt(0).toUpperCase()}${day.slice(1)}, ${number} às ${time}`;
}

/** Valores para os campos de data e hora, no horário de Brasília. */
export function toInputs(date: Date | string): { date: string; time: string } {
  const text = new Date(date).toLocaleString("sv-SE", { timeZone: TIME_ZONE });
  return { date: text.slice(0, 10), time: text.slice(11, 16) };
}

/** O contrário de toInputs: data e hora de Brasília para instante em ISO. */
export function fromInputs(date: string, time: string): string {
  const asUtc = new Date(`${date}T${time}:00Z`);
  const shown = toInputs(asUtc);
  const offset = asUtc.getTime() - new Date(`${shown.date}T${shown.time}:00Z`).getTime();
  return new Date(asUtc.getTime() + offset).toISOString();
}

const digits = (text: string, max: number) => text.replace(/\D/g, "").slice(0, max);

/** Formata enquanto a pessoa digita: dd/mm/aaaa. */
export function maskDate(text: string): string {
  const d = digits(text.replace(/^(\d)\//, "0$1/"), 8);
  return [d.slice(0, 2), d.slice(2, 4), d.slice(4)].filter(Boolean).join("/");
}

/** Formata enquanto a pessoa digita: hh:mm, de 00:00 a 23:59. */
export function maskTime(text: string): string {
  const d = digits(text.replace(/^(\d):/, "0$1:"), 4);
  return [d.slice(0, 2), d.slice(2)].filter(Boolean).join(":");
}

/** "2026-12-30" -> "30/12/2026" */
export const isoToBr = (date: string) => date.split("-").reverse().join("/");

/** "30/12/2026" -> "2026-12-30". Data que não existe vira null. */
export function brToIso(text: string): string | null {
  const match = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(text);
  if (!match) return null;
  const iso = `${match[3]}-${match[2]}-${match[1]}`;
  const date = new Date(`${iso}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(iso) ? iso : null;
}

export const isTime = (text: string) => /^([01]\d|2[0-3]):[0-5]\d$/.test(text);

/** Dia da semana de uma data "2026-12-30". */
export const weekday = (date: string) =>
  new Intl.DateTimeFormat("pt-BR", { timeZone: "UTC", weekday: "long" }).format(new Date(`${date}T00:00:00Z`));
