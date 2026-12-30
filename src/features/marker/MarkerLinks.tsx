import { useEffect, useState } from "react";
import { useGroup } from "../../app/GroupLayout";
import { markers } from "../../data";
import type { MarkerLinks as Links } from "../../data/repositories";
import { formatGameDate, formatShareDate } from "../../domain/formatDate";
import { Button, Confirm, Section } from "../../ui/controls";
import { useGame } from "../games/GameLayout";
import { canShareLink, shareLink } from "../share/shareFile";
import styles from "./Marker.module.css";

/** Um link por pessoa, para ajudar a marcar os jogos sem ter conta. */
export function MarkerLinks({ onChange }: { onChange: () => void }) {
  const { group } = useGroup();
  const { game } = useGame();
  const [data, setData] = useState<Links | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState<string | null>(null);
  const [closing, setClosing] = useState<{ id: string; label: string } | null>(null);

  // O nome aparece quando a pessoa abre o link: buscar de novo ao voltar do WhatsApp.
  useEffect(() => {
    let active = true;
    const load = () => !document.hidden && void markers.links(group.id, game.id).then((d) => active && setData(d), () => {});
    load();
    const timer = window.setInterval(load, 20_000);
    document.addEventListener("visibilitychange", load);
    return () => {
      active = false;
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", load);
    };
  }, [group.id, game.id]);

  async function run(task: () => Promise<Links>) {
    setBusy(true);
    setError(null);
    try {
      setData(await task());
      onChange();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function send(id: string, token: string) {
    const url = `${window.location.origin}/j/marcar/${token}`;
    const outcome = await shareLink(`Link para marcar os jogos de ${formatShareDate(game.startsAt)}:\n${url}`, url);
    if (outcome === "copied") setCopied(id);
    if (outcome === "failed") setError("Não foi possível copiar.");
  }

  const links = data?.links ?? [];
  return (
    <Section title="Marcadores">
      <p className={styles.hint}>
        Quem recebe o link começa e encerra jogos e marca gols, sem conta. Crie um para cada pessoa.
        {data && ` Vale até ${formatGameDate(data.expiresAt)}.`}
      </p>
      {links.length > 0 && (
        <ul className={styles.links}>
          {links.map(({ id, token, name }, i) => {
            const label = name ?? `Link ${i + 1}, ainda não aberto`;
            return (
              <li key={id}>
                <span>{label}</span>
                <button type="button" onClick={() => send(id, token)}>
                  <span aria-live="polite">{copied === id ? "Copiado" : canShareLink() ? "Enviar" : "Copiar"}</span>
                </button>
                <button type="button" aria-label={`Desativar: ${label}`} onClick={() => setClosing({ id, label })}>
                  Desativar
                </button>
              </li>
            );
          })}
        </ul>
      )}
      {error && <p role="alert">{error}</p>}
      <div className={styles.action}>
        <Button disabled={busy} onClick={() => run(() => markers.invite(group.id, game.id))}>
          Convidar marcador
        </Button>
      </div>
      {closing && (
        <Confirm
          title="Desativar este link?"
          detail={`${closing.label}. Ele para de funcionar na hora. O que já foi marcado continua.`}
          action="Desativar"
          onCancel={() => setClosing(null)}
          onConfirm={() => {
            const { id } = closing;
            setClosing(null);
            void run(async () => {
              await markers.revoke(group.id, game.id, id);
              return markers.links(group.id, game.id);
            });
          }}
        />
      )}
    </Section>
  );
}
