import { useState } from "react";
import { Link, useNavigate } from "react-router";
import { useGroup } from "../../app/GroupLayout";
import { games, players as playersData } from "../../data";
import { useData } from "../../data/useData";
import { overall } from "../../domain/overall";
import { ActionBar, Button, Confirm } from "../../ui/controls";
import { CheckIcon } from "../../ui/icons";
import { Screen, Status } from "../../ui/Screen";
import styles from "./AttendanceScreen.module.css";
import { GameSteps, useGame } from "./GameLayout";
import { useAttendance } from "./useAttendance";

const MIN_PER_TEAM = 2;

function summary(present: number, places: number): string {
  if (present === places) return "times completos";
  const n = Math.abs(places - present);
  if (present > places) return n === 1 ? "1 reserva" : `${n} reservas`;
  return n === 1 ? "falta 1" : `faltam ${n}`;
}

export function AttendanceScreen() {
  const { group, sport } = useGroup();
  const { game, setGame } = useGame();
  const navigate = useNavigate();
  const { data, error } = useData(`players:${group.id}`, () => playersData.list(group.id));
  const attendance = useAttendance(group.id, game, setGame);
  const [drawing, setDrawing] = useState(false);
  const [failed, setFailed] = useState<string | null>(null);
  if (!data) return <Status error={error} />;

  // Quem foi excluído do grupo mas já estava neste jogo continua na lista.
  const known = new Set(data.map((p) => p.id));
  const everyone = [...data, ...game.players.filter((p) => !known.has(p.id))];
  const { ids } = attendance;
  const all = everyone.length > 0 && everyone.every((p) => ids.has(p.id));
  const needed = game.teamCount * MIN_PER_TEAM;
  const teamsPath = `/g/${group.id}/jogos/${game.id}/times`;

  const toggle = (id: string) => {
    const next = new Set(ids);
    if (!next.delete(id)) next.add(id);
    attendance.change(next);
  };

  async function draw() {
    setDrawing(true);
    setFailed(null);
    try {
      if (await attendance.flush()) {
        setGame(await games.draw(group.id, game.id));
        navigate(teamsPath, { replace: true });
        return;
      }
    } catch (e) {
      setFailed((e as Error).message);
    }
    setDrawing(false);
  }

  return (
    <Screen top={<GameSteps current="presenca" game={game} />}>
      {everyone.length === 0 ? (
        <p className={styles.empty}>
          Nenhum jogador no grupo. <Link to={`/g/${group.id}/jogadores/novo`}>Cadastrar jogador</Link>
        </p>
      ) : (
        <>
          <div className={styles.head}>
            <p role="status">
              <b>{ids.size}</b> {summary(ids.size, game.teamCount * game.playersPerTeam)}
            </p>
            <Button variant="text" onClick={() => attendance.change(new Set(all ? [] : everyone.map((p) => p.id)))}>
              {all ? "Desmarcar todos" : "Marcar todos"}
            </Button>
          </div>
          <ul>
            {everyone.map((p) => (
              <li key={p.id}>
                <label className={styles.row}>
                  <input type="checkbox" checked={ids.has(p.id)} onChange={() => toggle(p.id)} />
                  <span className={styles.box}>{ids.has(p.id) && <CheckIcon />}</span>
                  <span className={styles.name}>{p.name}</span>
                  <span className={styles.position}>{sport.config.positions.find((x) => x.id === p.primaryPositionId)?.abbr}</span>
                  <span className={styles.overall}>{overall(sport.config, p.primaryPositionId, p.ratings)}</span>
                </label>
              </li>
            ))}
          </ul>
        </>
      )}

      {attendance.asking && (
        <Confirm title="Isso apaga o sorteio atual" action="Apagar sorteio" onCancel={attendance.cancel} onConfirm={attendance.confirm} />
      )}

      <ActionBar error={failed ?? attendance.error}>
        {attendance.upToDate ? (
          <Button variant="primary" onClick={() => navigate(teamsPath, { replace: true })}>
            Ver times
          </Button>
        ) : (
          <Button variant="primary" disabled={drawing || ids.size < needed} onClick={draw}>
            {ids.size < needed ? `Marque pelo menos ${needed}` : drawing ? "Sorteando" : "Sortear"}
          </Button>
        )}
      </ActionBar>
    </Screen>
  );
}
