import { useEffect, useState } from "react";
import { useLocation, useNavigate } from "react-router";
import { useGroup } from "../../app/GroupLayout";
import { players as playersData } from "../../data";
import { useData } from "../../data/useData";
import { overall, shownOverall } from "../../domain/overall";
import { MIN_TEAMS } from "../../domain/gameOptions";
import { ActionBar, Button, Confirm } from "../../ui/controls";
import { CheckIcon } from "../../ui/icons";
import { Screen, Status } from "../../ui/Screen";
import styles from "./AttendanceScreen.module.css";
import { GameSteps, lostMatches, MIN_PER_TEAM, useGame } from "./GameLayout";

const NEEDED = MIN_TEAMS * MIN_PER_TEAM;

/** Busca sem diferenciar maiúsculas nem acentos. */
const plain = (text: string) => text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().trim();

export function AttendanceScreen() {
  const { group, sport } = useGroup();
  const { game, autosave } = useGame();
  const navigate = useNavigate();
  const { data, error } = useData(`players:${group.id}`, () => playersData.list(group.id));
  const ids = new Set(autosave.draft?.playerIds ?? game.players.map((p) => p.id));
  const mark = (next: Iterable<string>) => autosave.change({ playerIds: [...next] });
  const [search, setSearch] = useState("");
  const [busy, setBusy] = useState(false);

  // Voltou do cadastro: quem acabou de ser criado já entra marcado.
  const created = (useLocation().state as { created?: string } | null)?.created;
  useEffect(() => {
    if (!created) return;
    mark(new Set([...ids, created]));
    navigate(".", { replace: true, state: null });
  }, [created]);

  if (!data) return <Status error={error} />;

  // Quem foi excluído do grupo mas já estava neste jogo continua na lista.
  const known = new Set(data.map((p) => p.id));
  const everyone = [...data, ...game.players.filter((p) => !known.has(p.id))];
  const all = everyone.length > 0 && everyone.every((p) => ids.has(p.id));
  const shown = everyone.filter((p) => plain(`${p.name} ${p.nickname ?? ""}`).includes(plain(search)));

  const toggle = (id: string) => {
    const next = new Set(ids);
    if (!next.delete(id)) next.add(id);
    mark(next);
  };

  /** Só sai da tela com a presença salva. */
  async function go(to: string, state?: object) {
    setBusy(true);
    if (await autosave.flush()) navigate(to, { replace: true, state });
    else setBusy(false);
  }

  return (
    <Screen top={<GameSteps current="presenca" game={game} />}>
      {everyone.length === 0 ? (
        <p className={styles.empty}>Nenhum jogador no grupo.</p>
      ) : (
        <>
          <div className={styles.head}>
            <p role="status">
              <b>{ids.size}</b> {ids.size === 1 ? "presente" : "presentes"}
            </p>
            {!search && (
              <Button variant="text" onClick={() => mark(all ? [] : everyone.map((p) => p.id))}>
                {all ? "Desmarcar todos" : "Marcar todos"}
              </Button>
            )}
          </div>
          <input
            type="search"
            className={styles.search}
            aria-label="Buscar jogador"
            placeholder="Buscar jogador"
            autoComplete="off"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          {shown.length === 0 && <p className={styles.empty}>Ninguém com esse nome.</p>}
          <ul>
            {shown.map((p) => (
              <li key={p.id}>
                <label className={styles.row}>
                  <input type="checkbox" checked={ids.has(p.id)} onChange={() => toggle(p.id)} />
                  <span className={styles.box}>{ids.has(p.id) && <CheckIcon />}</span>
                  <span className={styles.name}>
                    {p.name}
                    {p.nickname && <small>{p.nickname}</small>}
                  </span>
                  <span className={styles.position}>{sport.config.positions.find((x) => x.id === p.primaryPositionId)?.abbr}</span>
                  <span className={p.unknown ? `${styles.overall} ${styles.unknown}` : styles.overall}>
                    {shownOverall(p, overall(sport.config, p.primaryPositionId, p.ratings))}
                  </span>
                </label>
              </li>
            ))}
          </ul>
        </>
      )}

      {autosave.asking && (
        <Confirm title="Isso apaga o sorteio atual" detail={lostMatches(game)} action="Apagar sorteio" onCancel={autosave.cancel} onConfirm={autosave.confirm} />
      )}

      <ActionBar error={autosave.error}>
        <Button disabled={busy} onClick={() => go("novo-jogador")}>
          Novo jogador
        </Button>
        {autosave.upToDate ? (
          <Button variant="primary" disabled={busy} onClick={() => go("../times")}>
            Ver times
          </Button>
        ) : (
          <Button variant="primary" disabled={busy || ids.size < NEEDED} onClick={() => go("../configurar", { fromAttendance: true })}>
            {ids.size < NEEDED ? `Marque ${NEEDED} ou mais` : "Continuar"}
          </Button>
        )}
      </ActionBar>
    </Screen>
  );
}
