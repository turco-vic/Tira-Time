import type { SportConfig } from "./types.js";

/** Devolve a lista de problemas da config. Vazia: está válida. */
export function validateSport(config: SportConfig): string[] {
  const problems: string[] = [];
  const ids = (items: { id: string }[], label: string) => {
    const set = new Set(items.map((i) => i.id));
    if (set.size !== items.length) problems.push(`${label}: id repetido`);
    return set;
  };
  const blocks = ids(config.attributeBlocks, "blocos");
  const attributes = ids(config.attributes, "atributos");
  const areas = ids(config.areas, "áreas");
  const positions = ids(config.positions, "posições");
  const fields = ids(config.fieldTypes, "campos");
  ids(config.formations, "formações");

  for (const a of config.attributes) {
    if (!blocks.has(a.blockId)) problems.push(`${a.id}: bloco inexistente`);
  }

  const { min, max, initial, labels } = config.ratingScale;
  if (![min, max, initial].every(Number.isInteger) || min >= max || initial < min || initial > max) {
    problems.push("escala de notas inválida");
  }
  if (labels.length !== max - min + 1) problems.push("escala de notas: falta ou sobra rótulo");

  for (const p of config.positions) {
    if (!areas.has(p.areaId)) problems.push(`${p.id}: área inexistente`);
    for (const a of Object.keys(p.weights)) {
      if (!attributes.has(a)) problems.push(`${p.id}: atributo inexistente (${a})`);
    }
    const total = Object.values(p.weights).reduce((sum, w) => sum + w, 0);
    if (total !== 100) problems.push(`${p.id}: pesos somam ${total}, não 100`);
  }
  for (const f of config.fieldTypes) {
    if (!(1 <= f.minPlayers && f.minPlayers <= f.defaultPlayers && f.defaultPlayers <= f.maxPlayers)) {
      problems.push(`${f.id}: limites de jogadores inválidos`);
    }
  }
  for (const f of config.formations) {
    if (f.playerCount !== f.slots.length) problems.push(`${f.id}: playerCount não bate com as vagas`);
    if (!fields.has(f.fieldTypeId)) problems.push(`${f.id}: campo inexistente`);
    ids(f.slots, `${f.id}, vagas`);
    for (const s of f.slots) {
      if (!positions.has(s.positionId)) problems.push(`${f.id}/${s.id}: posição inexistente`);
      if (s.x < 0 || s.x > 100 || s.y < 0 || s.y > 100) problems.push(`${f.id}/${s.id}: fora do campo`);
    }
  }
  if (config.rotatingPositionId && !positions.has(config.rotatingPositionId)) {
    problems.push("posição de rodízio inexistente");
  }
  return problems;
}
