import { useCallback, useEffect, useRef, useState } from "react";
import { games } from "../../data";
import { DrawWouldBeLost, type GameDetails } from "../../data/repositories";

const SAVE_DELAY = 600;

/**
 * Marca presença na hora e salva sozinho logo depois, um pedido por vez.
 * Se o jogo já tem sorteio, a primeira mudança pede confirmação.
 */
export function useAttendance(groupId: string, game: GameDetails, setGame: (game: GameDetails) => void) {
  const [ids, setIds] = useState(() => new Set(game.players.map((p) => p.id)));
  const [asking, setAsking] = useState<Set<string> | null>(null);
  const [error, setError] = useState<string | null>(null);
  const discard = useRef(false);
  const pending = useRef<Set<string> | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const queue = useRef<Promise<boolean>>(Promise.resolve(true));

  /** Envia o que falta. Devolve se está tudo salvo. */
  const flush = useCallback((): Promise<boolean> => {
    clearTimeout(timer.current);
    queue.current = queue.current.then(async (saved) => {
      const next = pending.current;
      if (!next) return saved;
      pending.current = null;
      try {
        setGame(await games.update(groupId, game.id, { playerIds: [...next] }, discard.current));
        setError(null);
        return true;
      } catch (e) {
        pending.current ??= next; // tenta de novo na próxima mudança ou no sorteio
        if (e instanceof DrawWouldBeLost) setAsking(pending.current);
        else setError((e as Error).message);
        return false;
      }
    });
    return queue.current;
  }, [groupId, game.id, setGame]);

  // Sair da tela não pode perder o que foi marcado.
  useEffect(() => () => void (pending.current && flush()), [flush]);

  function apply(next: Set<string>) {
    setIds(next);
    pending.current = next;
    clearTimeout(timer.current);
    timer.current = setTimeout(flush, SAVE_DELAY);
  }

  return {
    ids,
    error,
    flush,
    /** O sorteio guardado ainda corresponde aos presentes marcados. */
    upToDate: !!game.drawResult && !discard.current,
    change: (next: Set<string>) => (game.drawResult && !discard.current ? setAsking(next) : apply(next)),
    asking: asking !== null,
    cancel: () => {
      setAsking(null);
      // Recusou apagar um sorteio que outro admin fez: volta ao que está salvo.
      if (pending.current) {
        pending.current = null;
        setIds(new Set(game.players.map((p) => p.id)));
      }
    },
    confirm: () => {
      discard.current = true;
      if (asking) apply(asking);
      setAsking(null);
    },
  };
}
