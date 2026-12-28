import type { FieldType, Formation, RotatingMode, Slot, SportConfig } from "./types.js";

/** No modo "field", os times jogam sem a vaga de rodízio. */
const withoutRotating = (config: SportConfig, mode: RotatingMode) => mode === "field" && !!config.rotatingPositionId;

/** Limites de jogadores por time. Sem a vaga de rodízio, cada um é um a menos. */
export function sizeLimits(config: SportConfig, field: FieldType, mode: RotatingMode) {
  const less = withoutRotating(config, mode) ? 1 : 0;
  return { min: field.minPlayers - less, max: field.maxPlayers - less, usual: field.defaultPlayers - less };
}

/** Formações para um campo e número de jogadores. Nunca vazia: se não houver cadastrada, gera uma. */
export function formationsFor(config: SportConfig, fieldTypeId: string, playerCount: number, mode: RotatingMode = "team"): Formation[] {
  if (withoutRotating(config, mode)) {
    return formationsFor(config, fieldTypeId, playerCount + 1).map((f) => ({
      ...f,
      playerCount,
      slots: f.slots.filter((s) => s.positionId !== config.rotatingPositionId),
    }));
  }
  const registered = config.formations.filter((f) => f.fieldTypeId === fieldTypeId && f.playerCount === playerCount);
  return registered.length ? registered : [generateFormation(config, fieldTypeId, playerCount)];
}

/** A formação pedida, ou a primeira se nenhuma foi pedida. `undefined` se a pedida não serve. */
export function chooseFormation(
  config: SportConfig,
  fieldTypeId: string,
  playerCount: number,
  formationId?: string,
  mode: RotatingMode = "team",
) {
  const options = formationsFor(config, fieldTypeId, playerCount, mode);
  return formationId ? options.find((f) => f.id === formationId) : options[0];
}

const FRONT = 18;
const BACK = 72;

/**
 * Parte da formação mais próxima e ajusta um jogador de linha por vez: entra na área com
 * menos gente, sai da área com mais. No fim, cada área vira uma linha do campo.
 */
export function generateFormation(config: SportConfig, fieldTypeId: string, playerCount: number): Formation {
  const distance = (f: Formation) => (f.fieldTypeId === fieldTypeId ? 0 : 1000) + Math.abs(f.playerCount - playerCount);
  const base = [...config.formations].sort((a, b) => distance(a) - distance(b))[0];

  const isLine = (positionId: string) => positionId !== config.rotatingPositionId;
  const areaOf = (positionId: string) => config.positions.find((p) => p.id === positionId)?.areaId;
  const lines = config.areas
    .map((area) => ({
      positions: config.positions.filter((p) => p.areaId === area.id && isLine(p.id)),
      slots: (base?.slots ?? []).filter((s) => isLine(s.positionId) && areaOf(s.positionId) === area.id),
    }))
    .filter((line) => line.positions.length > 0);

  const rotating: Slot | undefined =
    base?.slots.find((s) => !isLine(s.positionId)) ??
    (config.rotatingPositionId ? { id: "rotating", positionId: config.rotatingPositionId, x: 50, y: 91 } : undefined);

  const usedHere = config.formations.filter((f) => f.fieldTypeId === fieldTypeId).flatMap((f) => f.slots);
  let added = 0;
  const total = () => lines.reduce((sum, line) => sum + line.slots.length, 0) + (rotating ? 1 : 0);

  while (total() < playerCount) {
    const line = lines.reduce((least, l) => (l.slots.length < least.slots.length ? l : least));
    // Prefere a posição menos repetida na linha e que já apareça neste tipo de campo.
    const score = (id: string) =>
      line.slots.filter((s) => s.positionId === id).length + (usedHere.some((s) => s.positionId === id) ? 0 : 100);
    const position = line.positions.reduce((best, p) => (score(p.id) < score(best.id) ? p : best));
    const middle = Math.ceil(line.slots.length / 2);
    line.slots.splice(middle, 0, { id: `extra-${++added}`, positionId: position.id, x: 50, y: 0 });
  }
  while (total() > playerCount && lines.some((l) => l.slots.length)) {
    const line = lines.reduce((most, l) => (l.slots.length > most.slots.length ? l : most));
    line.slots.splice(Math.floor(line.slots.length / 2), 1);
  }

  const rows = lines.filter((line) => line.slots.length);
  const slots = rows.flatMap((line, row) => {
    const y = rows.length > 1 ? BACK - (row * (BACK - FRONT)) / (rows.length - 1) : (BACK + FRONT) / 2;
    const n = line.slots.length;
    return line.slots.map((slot, i) => ({ ...slot, x: Math.round(((i + 0.5) / n) * 100), y: Math.round(y) }));
  });

  return {
    id: `auto-${fieldTypeId}-${playerCount}`,
    name: rows.map((line) => line.slots.length).join("-"),
    fieldTypeId,
    playerCount,
    slots: rotating ? [rotating, ...slots] : slots,
  };
}
