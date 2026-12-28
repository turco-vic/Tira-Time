import { Link, useNavigate } from "react-router";
import { GroupSwitch, useGroup } from "../../app/GroupLayout";
import { InstallHint } from "../../app/InstallHint";
import { games, players } from "../../data";
import type { GameSummary } from "../../data/repositories";
import { useData } from "../../data/useData";
import { formatGameDate } from "../../domain/formatDate";
import { ActionBar, Button, Section } from "../../ui/controls";
import { Screen, Status } from "../../ui/Screen";
import styles from "./GamesScreen.module.css";

/** Um jogo continua sendo "o próximo" até algumas horas depois de começar. */
const ONGOING_MS = 3 * 60 * 60 * 1000;

const target = (g: GameSummary) => `${g.id}/${g.drawn ? "times" : "presenca"}`;
const status = (g: GameSummary) => (g.drawn ? "Times sorteados" : g.playerCount === 1 ? "1 presente" : `${g.playerCount} presentes`);

export function GamesScreen() {
  const { group, sport } = useGroup();
  const navigate = useNavigate();
  const { data, error } = useData(`games:${group.id}`, () => games.list(group.id));
  const roster = useData(`players:${group.id}`, () => players.list(group.id));
  if (!data || !roster.data) return <Status error={error ?? roster.error} />;
  const noPlayers = roster.data.length === 0;

  const format = (g: GameSummary) => `${sport.config.fieldTypes.find((f) => f.id === g.fieldTypeId)?.name ?? ""} ${g.playersPerTeam}`;
  const limit = Date.now() - ONGOING_MS;
  // A lista vem da mais nova para a mais antiga.
  const upcoming = data.filter((g) => new Date(g.startsAt).getTime() >= limit).reverse();
  const past = data.filter((g) => new Date(g.startsAt).getTime() < limit);
  const [next, ...later] = upcoming;

  const list = (title: string, items: GameSummary[]) =>
    items.length > 0 && (
      <Section title={title}>
        <ul>
          {items.map((g) => (
            <li key={g.id}>
              <Link to={target(g)} className={styles.row}>
                <span>{formatGameDate(g.startsAt)}</span>
                <span className={styles.meta}>{format(g)}</span>
              </Link>
            </li>
          ))}
        </ul>
      </Section>
    );

  return (
    <Screen title="Jogos" top={<GroupSwitch />}>
      {noPlayers ? (
        <p className={styles.meta}>Cadastre os jogadores primeiro.</p>
      ) : (
        data.length === 0 && <p className={styles.meta}>Nenhum jogo ainda.</p>
      )}
      {next && (
        <Link to={target(next)} className={styles.next}>
          <span>Próximo jogo</span>
          <strong>{formatGameDate(next.startsAt)}</strong>
          <span>
            {format(next)}
            {next.location && ` · ${next.location}`}
          </span>
          <span>{status(next)}</span>
        </Link>
      )}
      {list("Depois", later)}
      {list("Anteriores", past)}
      <InstallHint />
      <ActionBar>
        {noPlayers ? (
          <Button variant="primary" onClick={() => navigate(`/g/${group.id}/jogadores`)}>
            Ir para Jogadores
          </Button>
        ) : (
          <Button variant="primary" onClick={() => navigate("novo")}>
            Novo jogo
          </Button>
        )}
      </ActionBar>
    </Screen>
  );
}
