import { useCallback, useEffect, useRef, useState } from "react";
import { games } from "../../data";
import { NotSignedIn, Refused, type GameDetails, type GameEvent, type MatchSettings } from "../../data/repositories";
import type { Match } from "../../domain/matches";
import { isOn } from "../public/useLive";

const RETRY = 4000;
/** De quanto em quanto tempo buscar o que os marcadores fizeram. */
const EVERY = 5000;

/**
 * O placar muda na tela na hora e é salvo em seguida, um pedido por vez.
 * Sem conexão, o que falta fica guardado e é enviado de novo sozinho.
 */
export function useMatches(groupId: string, game: GameDetails, setGame: (game: GameDetails) => void) {
  const [error, setError] = useState<string | null>(null);
  const [events, setEvents] = useState<GameEvent[]>([]);
  const current = useRef(game);
  current.current = game;
  /** O último estado de cada coisa a salvar: vários toques seguidos viram um envio só. */
  const pending = useRef(new Map<string, () => Promise<unknown>>());
  const running = useRef(false);
  const timer = useRef<number>(undefined);
  /** Sobe a cada toque: uma busca que começou antes dele traria o placar antigo. */
  const touches = useRef(0);

  /** Depois de sair da tela, os envios continuam, mas o que chega não pode cobrir o que outra tela mudou. */
  const mounted = useRef(true);

  const show = useCallback(
    (change: Partial<GameDetails>) => {
      current.current = { ...current.current, ...change };
      if (mounted.current) setGame(current.current);
    },
    [setGame],
  );

  const refresh = useCallback(async () => {
    const started = touches.current;
    const live = await games.live(groupId, current.current.id).catch(() => null);
    if (!live) return;
    setEvents((before) => (JSON.stringify(before) === JSON.stringify(live.events) ? before : live.events));
    if (started !== touches.current || running.current || pending.current.size) return;
    if (JSON.stringify(live.matches) !== JSON.stringify(current.current.matches)) show({ matches: live.matches });
  }, [groupId, show]);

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
    if (!pending.current.size) void refresh();
  }, [groupId, show, refresh]);

  useEffect(() => {
    mounted.current = true;
    void refresh();
    const live = () => !document.hidden && void refresh();
    const poll = window.setInterval(() => isOn(current.current) && live(), EVERY);
    document.addEventListener("visibilitychange", live);
    return () => {
      mounted.current = false;
      window.clearInterval(poll);
      document.removeEventListener("visibilitychange", live);
    };
  }, [refresh]);

  // Sair da tela não perde o que falta: os envios continuam. Voltar a ter sinal envia na hora.
  useEffect(() => {
    const retry = () => void drain();
    window.addEventListener("online", retry);
    return () => window.removeEventListener("online", retry);
  }, [drain]);

  function send(key: string, task: () => Promise<unknown>) {
    touches.current++;
    pending.current.set(key, task);
    void drain();
  }

  return {
    error,
    events,
    refresh,
    save(change: Match) {
      const { matches } = current.current;
      const known = matches.find((m) => m.id === change.id);
      // A versão é sempre a última confirmada, mesmo que a tela ainda não tenha sido redesenhada.
      const match = { ...change, version: known?.version };
      show({ matches: known ? matches.map((m) => (m.id === match.id ? match : m)) : [...matches, match] });
      send(match.id, async () => {
        const base = current.current.matches.find((m) => m.id === match.id)?.version;
        const { version } = await games.saveMatch(groupId, game.id, { ...match, version: base });
        show({ matches: current.current.matches.map((m) => (m.id === match.id ? { ...m, version } : m)) });
      });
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
