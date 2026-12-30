import { useState } from "react";
import { useNavigate, useParams, type NavigateOptions } from "react-router";
import { useGroup } from "../../app/GroupLayout";
import { players } from "../../data";
import { NotFound, type PlayerInput } from "../../data/repositories";
import { useData } from "../../data/useData";
import { blocksFor, overall } from "../../domain/overall";
import { REPEATED_HINT, repeatedTitle, sameShownName, shownName } from "../../domain/playerNames";
import type { RatedPlayer } from "../../domain/types";
import { ActionBar, Button, Chips, Confirm, Labeled, Section } from "../../ui/controls";
import { RatingBar } from "../../ui/RatingBar";
import { Screen, Status } from "../../ui/Screen";
import styles from "./PlayerForm.module.css";

type Return = { to: string; label: string; state?: (saved: RatedPlayer) => NavigateOptions["state"] };

export const NewPlayer = () => <PlayerForm />;

/** Aberto pela presença: volta para ela com o jogador novo marcado. */
export function NewPlayerForGame() {
  const { group } = useGroup();
  const { gameId } = useParams();
  const to = `/g/${group.id}/jogos/${gameId}/presenca`;
  return <PlayerForm back={{ to, label: "Presença", state: (saved) => ({ created: saved.id }) }} />;
}

export function EditPlayer() {
  const { group } = useGroup();
  const { playerId } = useParams();
  const { data, error } = useData(`players:${group.id}`, () => players.list(group.id));
  if (!data) return <Status error={error} />;
  const player = data.find((p) => p.id === playerId);
  return player ? <PlayerForm key={player.id} player={player} /> : <Status error={new NotFound("Jogador não encontrado.")} />;
}

function PlayerForm({ player, back }: { player?: RatedPlayer; back?: Return }) {
  const { group, sport } = useGroup();
  const returnTo: Return = back ?? { to: `/g/${group.id}/jogadores`, label: "Jogadores" };
  const { attributes, positions, ratingScale } = sport.config;
  const navigate = useNavigate();
  const [name, setName] = useState(player?.name ?? "");
  const [nickname, setNickname] = useState(player?.nickname ?? "");
  const [primary, setPrimary] = useState(player?.primaryPositionId ?? null);
  const [secondary, setSecondary] = useState(player?.secondaryPositionIds ?? []);
  const [ratings, setRatings] = useState(() =>
    Object.fromEntries(attributes.map((a) => [a.id, player?.ratings[a.id] ?? ratingScale.initial])),
  );
  const [unknown, setUnknown] = useState(player?.unknown ?? false);
  const blocks = primary ? blocksFor(sport.config, [primary, ...secondary]) : [];
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [removing, setRemoving] = useState(false);
  const [repeated, setRepeated] = useState<string | null>(null);
  const options = positions.map((p) => ({ id: p.id, label: p.abbr }));

  async function run(action: () => Promise<RatedPlayer | void>) {
    setBusy(true);
    setError(null);
    try {
      const saved = await action();
      navigate(returnTo.to, { replace: true, state: saved && returnTo.state?.(saved) });
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
      setRemoving(false);
      setRepeated(null);
    }
  }

  const typed = { name: name.trim(), nickname: nickname.trim() || null };

  const renamed = typed.name !== player?.name || typed.nickname !== player.nickname;

  async function check() {
    if (!renamed) return save();
    setBusy(true);
    // Sem a lista não dá para comparar, mas isso não impede de salvar.
    const others = await players.list(group.id).catch(() => []);
    const same = others.find((p) => p.id !== player?.id && sameShownName(p, typed));
    if (!same) return save();
    setBusy(false);
    setRepeated(shownName(same));
  }

  function save() {
    if (!primary) return;
    const input: PlayerInput = {
      ...typed,
      primaryPositionId: primary,
      secondaryPositionIds: secondary.filter((id) => id !== primary),
      ratings: unknown ? {} : ratings,
    };
    void run(() => (player ? players.update(group.id, player.id, input) : players.create(group.id, input)));
  }

  return (
    <Screen back={{ to: returnTo.to, label: returnTo.label }}>
      <div className={styles.head}>
        <Labeled label="Nome">
          <input value={name} maxLength={60} autoComplete="off" autoCapitalize="words" onChange={(e) => setName(e.target.value)} />
        </Labeled>
        <output className={styles.overall} aria-label="Overall">
          {unknown ? "?" : primary ? overall(sport.config, primary, ratings) : "–"}
        </output>
      </div>

      <div className={styles.nickname}>
        <Labeled label="Apelido (opcional)">
          <input value={nickname} maxLength={30} autoComplete="off" autoCapitalize="words" onChange={(e) => setNickname(e.target.value)} />
        </Labeled>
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
        <label className={styles.unknown}>
          <input type="checkbox" role="switch" checked={unknown} onChange={(e) => setUnknown(e.target.checked)} />
          <span>Ainda não conheço</span>
        </label>
        {unknown && <p className={styles.hint}>No sorteio, conta com a média do grupo.</p>}
        {!unknown && !primary && <p className={styles.hint}>Escolha a posição principal para dar as notas.</p>}
        {!unknown &&
          blocks.map((block) => (
            <section key={block.id} className={styles.block} aria-label={block.name}>
              <h3>{block.name}</h3>
              {attributes
                .filter((a) => a.blockId === block.id)
                .map((a) => (
                  <RatingBar
                    key={a.id}
                    name={a.name}
                    scale={ratingScale}
                    value={ratings[a.id] ?? ratingScale.initial}
                    onChange={(value) => setRatings((r) => ({ ...r, [a.id]: value }))}
                  />
                ))}
            </section>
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
          detail="As peladas antigas continuam mostrando o nome."
          action="Excluir"
          onCancel={() => setRemoving(false)}
          onConfirm={() => run(() => players.remove(group.id, player.id))}
        />
      )}

      {repeated && (
        <Confirm
          title={repeatedTitle(repeated)}
          detail={REPEATED_HINT}
          action="Salvar mesmo assim"
          onCancel={() => setRepeated(null)}
          onConfirm={save}
        />
      )}

      <ActionBar error={error}>
        <Button variant="primary" disabled={busy || !name.trim() || !primary} onClick={check}>
          Salvar
        </Button>
      </ActionBar>
    </Screen>
  );
}
