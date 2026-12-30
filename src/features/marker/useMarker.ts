import { useCallback, useEffect, useRef, useState } from "react";
import { markers } from "../../data";
import { LinkClosed, Refused, type MarkedGame } from "../../data/repositories";
import { applyAction, type MarkAction } from "../../domain/marking";

const EVERY = 4000;
const RETRY = 3000;

/** Sem o id, que é criado aqui. */
export type NewAction = MarkAction extends infer A ? (A extends MarkAction ? Omit<A, "id"> : never) : never;

/**
 * Cada toque é uma ação na fila de envio, e aparece na hora. Sem sinal, a fila espera e tenta de novo:
 * o id da ação garante que ela conta uma vez só. Os jogos são buscados sempre, porque mais gente marca.
 */
export function useMarker(token: string, name: string | null) {
  const [game, setGame] = useState<MarkedGame | null>(null);
  const [queue, setQueue] = useState<MarkAction[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [closed, setClosed] = useState<string | null>(null);
  const waiting = useRef<MarkAction[]>([]);
  const sending = useRef(false);
  const touches = useRef(0);
  const timer = useRef<number>(undefined);
  const by = useRef(name);
  by.current = name;

  const refresh = useCallback(async () => {
    const started = touches.current;
    try {
      const next = await markers.game(token);
      if (started !== touches.current || waiting.current.length) return;
      setGame((before) => (JSON.stringify(before) === JSON.stringify(next) ? before : next));
      setClosed(null);
    } catch (e) {
      // Sem sinal fica o último placar. Link desativado ou times ainda não sorteados: não há o que mostrar.
      if (e instanceof Refused) setClosed(e.message);
    }
  }, [token]);

  const drain = useCallback(async () => {
    window.clearTimeout(timer.current);
    if (sending.current) return;
    sending.current = true;
    for (let action; (action = waiting.current[0]); ) {
      try {
        const { matches } = await markers.act(token, by.current ?? "", action);
        setGame((g) => g && { ...g, matches });
        setError(null);
      } catch (e) {
        if (e instanceof LinkClosed) setClosed(e.message);
        setError((e as Error).message);
        if (!(e instanceof Refused)) {
          timer.current = window.setTimeout(drain, RETRY);
          break;
        }
      }
      touches.current++;
      waiting.current = waiting.current.slice(1);
      setQueue(waiting.current);
    }
    sending.current = false;
    if (!waiting.current.length) void refresh();
  }, [token, refresh]);

  useEffect(() => {
    void refresh();
    const live = () => {
      if (document.hidden) return;
      if (waiting.current.length) void drain();
      else void refresh();
    };
    const poll = window.setInterval(live, EVERY);
    document.addEventListener("visibilitychange", live);
    window.addEventListener("online", live);
    return () => {
      window.clearInterval(poll);
      document.removeEventListener("visibilitychange", live);
      window.removeEventListener("online", live);
    };
  }, [refresh, drain]);

  // O que já foi tocado aparece antes de o servidor responder.
  const shown = game && {
    ...game,
    matches: queue.reduce(
      (matches, action) => matches.map((m) => (m.id === action.matchId ? (applyAction(m, action, new Date().toISOString()) ?? m) : m)),
      game.matches,
    ),
  };

  return {
    game: shown,
    closed,
    error,
    unsent: queue.length,
    act(action: NewAction) {
      setError(null);
      touches.current++;
      waiting.current = [...waiting.current, { ...action, id: crypto.randomUUID() }];
      setQueue(waiting.current);
      void drain();
    },
  };
}
