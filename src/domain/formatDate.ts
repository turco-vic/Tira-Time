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
