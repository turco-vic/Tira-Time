import { useState } from "react";
import { useNavigate, useParams } from "react-router";
import { useGroup } from "../../app/GroupLayout";
import { players } from "../../data";
import { NotFound, type PlayerInput } from "../../data/repositories";
import { useData } from "../../data/useData";
import { overall } from "../../domain/overall";
import type { RatedPlayer } from "../../domain/types";
import { ActionBar, Button, Chips, Confirm, Labeled, Section } from "../../ui/controls";
import { Screen, Status } from "../../ui/Screen";
import styles from "./PlayerForm.module.css";

const START_RATING = 5;

export const NewPlayer = () => <PlayerForm />;

export function EditPlayer() {
  const { group } = useGroup();
  const { playerId } = useParams();
  const { data, error } = useData(`players:${group.id}`, () => players.list(group.id));
  if (!data) return <Status error={error} />;
  const player = data.find((p) => p.id === playerId);
  return player ? <PlayerForm key={player.id} player={player} /> : <Status error={new NotFound("Jogador não encontrado.")} />;
}

function PlayerForm({ player }: { player?: RatedPlayer }) {
  const { group, sport } = useGroup();
  const { attributes, positions } = sport.config;
  const navigate = useNavigate();
  const [name, setName] = useState(player?.name ?? "");
  const [primary, setPrimary] = useState(player?.primaryPositionId ?? null);
  const [secondary, setSecondary] = useState(player?.secondaryPositionIds ?? []);
  const [ratings, setRatings] = useState(() =>
    Object.fromEntries(attributes.map((a) => [a.id, player?.ratings[a.id] ?? START_RATING])),
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [removing, setRemoving] = useState(false);
  const options = positions.map((p) => ({ id: p.id, label: p.abbr }));

  async function run(action: () => Promise<unknown>) {
    setBusy(true);
    setError(null);
    try {
      await action();
      navigate(`/g/${group.id}/jogadores`, { replace: true });
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
      setRemoving(false);
    }
  }

  function save() {
    if (!primary) return;
    const input: PlayerInput = {
      name: name.trim(),
      primaryPositionId: primary,
      secondaryPositionIds: secondary.filter((id) => id !== primary),
      ratings,
    };
    void run(() => (player ? players.update(group.id, player.id, input) : players.create(group.id, input)));
  }

  return (
    <Screen back={{ to: `/g/${group.id}/jogadores`, label: "Jogadores" }}>
      <div className={styles.head}>
        <Labeled label="Nome">
          <input value={name} maxLength={60} autoComplete="off" autoCapitalize="words" onChange={(e) => setName(e.target.value)} />
        </Labeled>
        <output className={styles.overall} aria-label="Overall">
          {primary ? overall(sport.config, primary, ratings) : "–"}
        </output>
      </div>

      <Section title="Posição principal">
        <Chips label="Posição principal" options={options} selected={primary ? [primary] : []} onToggle={setPrimary} />
      </Section>

      <Section title="Também joga de">
        <Chips
          label="Posições secundárias"
          options={options.filter((o) => o.id !== primary)}
          selected={secondary}
          onToggle={(id) => setSecondary((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]))}
        />
      </Section>

      <Section title="Notas">
        {attributes.map((a) => (
          <label key={a.id} className={styles.rating}>
            <span>{a.name}</span>
            <input
              type="range"
              min={1}
              max={10}
              step={1}
              value={ratings[a.id]}
              onChange={(e) => setRatings((r) => ({ ...r, [a.id]: Number(e.target.value) }))}
            />
            <b>{ratings[a.id]}</b>
          </label>
        ))}
      </Section>

      {player && (
        <p className={styles.remove}>
          <Button variant="text" onClick={() => setRemoving(true)}>
            Excluir jogador
          </Button>
        </p>
      )}

      {removing && player && (
        <Confirm
          title={`Excluir ${player.name}?`}
          detail="Os jogos antigos continuam mostrando o nome."
          action="Excluir"
          onCancel={() => setRemoving(false)}
          onConfirm={() => run(() => players.remove(group.id, player.id))}
        />
      )}

      <ActionBar error={error}>
        <Button variant="primary" disabled={busy || !name.trim() || !primary} onClick={save}>
          Salvar
        </Button>
      </ActionBar>
    </Screen>
  );
}
