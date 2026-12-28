import { Link, useNavigate } from "react-router";
import { useGroup } from "../../app/GroupLayout";
import { players } from "../../data";
import { useData } from "../../data/useData";
import { overall, shownOverall } from "../../domain/overall";
import { REPEATED_HINT, repeatedNames, repeatedTitle, shownName } from "../../domain/playerNames";
import { ActionBar, Button } from "../../ui/controls";
import { Screen, Status } from "../../ui/Screen";
import styles from "./PlayersScreen.module.css";

export function PlayersScreen() {
  const { group, sport } = useGroup();
  const navigate = useNavigate();
  const { data, error } = useData(`players:${group.id}`, () => players.list(group.id));
  if (!data) return <Status error={error} />;
  const abbr = (id: string) => sport.config.positions.find((p) => p.id === id)?.abbr;

  return (
    <Screen title="Jogadores">
      {data.length === 0 && <p className={styles.empty}>Cadastre quem costuma jogar.</p>}
      {repeatedNames(data).map((same) => (
        <div key={same[0]!.id} className={styles.repeated}>
          <p>
            {repeatedTitle(shownName(same[0]!))} {REPEATED_HINT}
          </p>
          {same.map((p) => (
            <Link key={p.id} to={p.id}>
              {p.name}
            </Link>
          ))}
        </div>
      ))}
      <ul>
        {data.map((p) => (
          <li key={p.id}>
            <Link to={p.id} className={styles.row}>
              <span className={styles.name}>
                {p.name}
                {p.nickname && <small>{p.nickname}</small>}
              </span>
              <span className={styles.position}>{abbr(p.primaryPositionId)}</span>
              <b aria-label={p.unknown ? "sem notas" : undefined} role={p.unknown ? "img" : undefined} className={p.unknown ? styles.unknown : undefined}>
                {shownOverall(p, overall(sport.config, p.primaryPositionId, p.ratings))}
              </b>
            </Link>
          </li>
        ))}
      </ul>
      <ActionBar>
        <Button variant="primary" onClick={() => navigate("novo")}>
          Novo jogador
        </Button>
      </ActionBar>
    </Screen>
  );
}
