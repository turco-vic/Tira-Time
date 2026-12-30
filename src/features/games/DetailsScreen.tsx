import { useState } from "react";
import { useNavigate } from "react-router";
import { useGroup } from "../../app/GroupLayout";
import { games } from "../../data";
import type { GameDetails, GameInput, GameSummary } from "../../data/repositories";
import { useData } from "../../data/useData";
import { formationsFor, sizeLimits } from "../../domain/formations";
import { brToIso, fromInputs, isoToBr, isTime, maskDate, maskTime, toInputs, weekday } from "../../domain/formatDate";
import { findMapUrl } from "../../domain/maps";
import type { SportConfig } from "../../domain/types";
import { ActionBar, Button, Confirm, Labeled } from "../../ui/controls";
import { BackLink, Screen, Status } from "../../ui/Screen";
import styles from "./DetailsScreen.module.css";
import { GameSteps, useGame } from "./GameLayout";

const DAY = 24 * 60 * 60 * 1000;

type Details = Pick<GameInput, "startsAt" | "location" | "mapUrl">;

/** Repete o último jogo na semana seguinte. */
function nextDetails(last?: GameSummary): Details {
  if (!last) return { startsAt: fromInputs(toInputs(new Date()).date, "20:00"), location: null, mapUrl: null };
  let next = new Date(last.startsAt).getTime() + 7 * DAY;
  while (next < Date.now()) next += 7 * DAY;
  return { startsAt: new Date(next).toISOString(), location: last.location, mapUrl: last.mapUrl };
}

/** Ponto de partida, até escolher uma das opções calculadas pelos presentes. */
function startingSetup(config: SportConfig, last?: GameSummary): Omit<GameInput, keyof Details | "playerIds"> {
  const field = config.fieldTypes.find((f) => f.id === last?.fieldTypeId) ?? config.fieldTypes[0]!;
  const same = last?.fieldTypeId === field.id ? last : undefined;
  const rotatingMode = last?.rotatingMode ?? "team";
  const playersPerTeam = same?.playersPerTeam ?? sizeLimits(config, field, rotatingMode).usual;
  const formations = formationsFor(config, field.id, playersPerTeam, rotatingMode);
  const formation = formations.find((f) => f.id === same?.formation.id) ?? formations[0]!;
  return { fieldTypeId: field.id, playersPerTeam, formationId: formation.id, teamCount: 2, drawMode: last?.drawMode ?? "balanced", rotatingMode };
}

export function NewGame() {
  const { group, sport } = useGroup();
  const navigate = useNavigate();
  const { data, error } = useData(`games:${group.id}`, () => games.list(group.id));
  if (!data) return <Status error={error} />;
  const [last] = data;
  return (
    <DetailsForm
      initial={nextDetails(last)}
      save={async (details) => {
        const game = await games.create(group.id, { ...startingSetup(sport.config, last), ...details, playerIds: [] });
        navigate(`/g/${group.id}/jogos/${game.id}/presenca`, { replace: true });
      }}
    />
  );
}

export function EditDetails() {
  const { group } = useGroup();
  const { game, setGame } = useGame();
  const navigate = useNavigate();
  return (
    <DetailsForm
      initial={game}
      game={game}
      save={async (details) => {
        setGame(await games.update(group.id, game.id, details, false));
        navigate("../presenca", { replace: true });
      }}
    />
  );
}

type Props = { initial: Details; game?: GameDetails; save: (details: Details) => Promise<void> };

function DetailsForm({ initial, game, save }: Props) {
  const { group } = useGroup();
  const navigate = useNavigate();
  const [date, setDate] = useState(() => isoToBr(toInputs(initial.startsAt).date));
  const [time, setTime] = useState(() => toInputs(initial.startsAt).time);
  const [location, setLocation] = useState(initial.location ?? "");
  /** Nulo: ainda não mexeram. O link que veio preenchido só vale para o local que veio com ele. */
  const [typedMap, setTypedMap] = useState<string | null>(null);
  const map = (typedMap ?? (location.trim() === (initial.location ?? "") ? initial.mapUrl : null) ?? "").trim();
  const mapUrl = findMapUrl(map);
  const badMap = map !== "" && !mapUrl;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [removing, setRemoving] = useState(false);
  const isoDate = brToIso(date);
  const badDate = date.length === 10 && !isoDate;
  const badTime = time.length === 5 && !isTime(time);
  const gamesPath = `/g/${group.id}/jogos`;

  async function run(action: () => Promise<void>) {
    setBusy(true);
    setError(null);
    try {
      await action();
    } catch (e) {
      setRemoving(false);
      setError((e as Error).message);
      setBusy(false);
    }
  }

  return (
    <Screen
      title={game ? undefined : "Nova pelada"}
      top={game ? <GameSteps current="dados" game={game} /> : <BackLink to={gamesPath} label="Peladas" />}
    >
      <div className={styles.when}>
        <Labeled label="Data">
          <input
            inputMode="numeric"
            autoComplete="off"
            placeholder="dd/mm/aaaa"
            aria-invalid={badDate}
            aria-describedby="quando"
            value={date}
            onChange={(e) => setDate(maskDate(e.target.value))}
          />
        </Labeled>
        <Labeled label="Hora">
          <input
            inputMode="numeric"
            autoComplete="off"
            placeholder="20:00"
            aria-invalid={badTime}
            aria-describedby="quando"
            value={time}
            onChange={(e) => setTime(maskTime(e.target.value))}
          />
        </Labeled>
      </div>
      <p id="quando" className={styles.hint} role="status">
        {badDate ? "Essa data não existe." : badTime ? "Use a hora de 00:00 a 23:59." : isoDate && weekday(isoDate)}
      </p>
      <Labeled label="Local (opcional)">
        <input value={location} maxLength={120} autoComplete="off" onChange={(e) => setLocation(e.target.value)} />
      </Labeled>
      <div className={styles.map}>
        <Labeled label="Link do mapa (opcional)">
          <input
            inputMode="url"
            autoComplete="off"
            autoCapitalize="off"
            spellCheck={false}
            maxLength={2000}
            placeholder="Google Maps ou Waze"
            aria-invalid={badMap}
            aria-describedby="mapa"
            value={typedMap ?? map}
            onChange={(e) => setTypedMap(e.target.value)}
          />
        </Labeled>
        <p id="mapa" className={styles.hint} role="status">
          {badMap ? "Cole um link do Google Maps ou do Waze." : !map && location.trim() ? "Sem link, o texto leva uma busca pelo nome do local." : ""}
        </p>
      </div>

      {game && (
        <p className={styles.remove}>
          <Button variant="text" onClick={() => setRemoving(true)}>
            Apagar pelada
          </Button>
        </p>
      )}
      {removing && game && (
        <Confirm
          title="Apagar esta pelada?"
          action="Apagar"
          onCancel={() => setRemoving(false)}
          onConfirm={() =>
            run(async () => {
              await games.remove(group.id, game.id);
              navigate(gamesPath, { replace: true });
            })
          }
        />
      )}

      <ActionBar error={error}>
        <Button
          variant="primary"
          disabled={busy || badMap || !isoDate || !isTime(time)}
          onClick={() => isoDate && run(() => save({ startsAt: fromInputs(isoDate, time), location: location.trim() || null, mapUrl }))}
        >
          Continuar
        </Button>
      </ActionBar>
    </Screen>
  );
}
