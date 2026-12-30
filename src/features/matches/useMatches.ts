import { useCallback, useEffect, useRef, useState } from "react";
import { games } from "../../data";
import { NotSignedIn, Refused, type GameDetails, type MatchSettings } from "../../data/repositories";
import type { Match } from "../../domain/matches";

const RETRY = 4000;

/**
 * O placar muda na tela na hora e é salvo em seguida, um pedido por vez.
 * Sem conexão, o que falta fica guardado e é enviado de novo sozinho.
 */
export function useMatches(groupId: string, game: GameDetails, setGame: (game: GameDetails) => void) {
  const [error, setError] = useState<string | null>(null);
  const current = useRef(game);
  current.current = game;
  /** O último estado de cada coisa a salvar: vários toques seguidos viram um envio só. */
  const pending = useRef(new Map<string, () => Promise<unknown>>());
  const running = useRef(false);
  const timer = useRef<number>(undefined);

  const show = useCallback(
    (change: Partial<GameDetails>) => {
      current.current = { ...current.current, ...change };
      setGame(current.current);
    },
    [setGame],
  );

  const drain = useCallback(async () => {
    window.clearTimeout(timer.current);
    if (running.current) return;
    running.current = true;
    for (let next; (next = pending.current.entries().next().value); ) {
      const [key, task] = next;
      pending.current.delete(key);
      try {
        await task();
        setError(null);
      } catch (e) {
        setError((e as Error).message);
        if (e instanceof Refused) {
          // Outro admin apagou o jogo ou mudou os times: vale o que está salvo.
          const saved = await games.get(groupId, current.current.id).catch(() => null);
          if (saved) {
            pending.current.clear();
            show(saved);
            break;
          }
        }
        // Volta para o começo: os jogos da fila são criados na ordem em que foram montados.
        if (!pending.current.has(key)) pending.current = new Map([[key, task], ...pending.current]);
        if (!(e instanceof NotSignedIn)) timer.current = window.setTimeout(drain, RETRY);
        break;
      }
    }
    running.current = false;
  }, [groupId, show]);

  // Sair da tela não perde o que falta: os envios continuam. Voltar a ter sinal envia na hora.
  useEffect(() => {
    const retry = () => void drain();
    window.addEventListener("online", retry);
    return () => window.removeEventListener("online", retry);
  }, [drain]);

  function send(key: string, task: () => Promise<unknown>) {
    pending.current.set(key, task);
    void drain();
  }

  return {
    error,
    save(match: Match) {
      const { matches } = current.current;
      const exists = matches.some((m) => m.id === match.id);
      show({ matches: exists ? matches.map((m) => (m.id === match.id ? match : m)) : [...matches, match] });
      send(match.id, () => games.saveMatch(groupId, game.id, match));
    },
    remove(id: string) {
      show({ matches: current.current.matches.filter((m) => m.id !== id) });
      send(id, () => games.removeMatch(groupId, game.id, id));
    },
    settings(change: Partial<MatchSettings>) {
      show(change);
      const { matchMinutes, matchRule } = current.current;
      send("settings", () => games.update(groupId, game.id, { matchMinutes, matchRule }, false));
    },
  };
}

export type MatchActions = ReturnType<typeof useMatches>;
