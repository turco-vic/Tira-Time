import { useCallback, useEffect, useRef, useState } from "react";
import { games } from "../../data";
import { DrawWouldBeLost, type GameDetails, type GameInput } from "../../data/repositories";

type Patch = Partial<GameInput>;
export type Autosave = ReturnType<typeof useAutosave>;

/**
 * Presença e configuração mudam na hora e são salvas sozinhas, um pedido por vez.
 * O que muda durante um envio vai junto no próximo.
 * Se o jogo já tem sorteio, a primeira mudança que o apagaria pede confirmação.
 */
export function useAutosave(groupId: string, game: GameDetails, setGame: (game: GameDetails) => void) {
  /** O que ainda não foi confirmado pela API, inclusive o que está a caminho. */
  const [draft, setDraft] = useState<Patch | null>(null);
  /** `conflict`: a API recusou porque outro admin sorteou enquanto a tela estava aberta. */
  const [asking, setAsking] = useState<{ patch: Patch; conflict: boolean } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const discard = useRef(false);
  const pending = useRef<Patch | null>(null);
  const sending = useRef<Promise<boolean> | null>(null);

  /** Envia o que falta. Devolve se está tudo salvo. */
  const flush = useCallback((): Promise<boolean> => {
    if (sending.current) return sending.current.then(flush);
    const next = pending.current;
    if (!next) return Promise.resolve(true);
    pending.current = null;

    async function send(patch: Patch) {
      try {
        const saved = await games.update(groupId, game.id, patch, discard.current);
        discard.current = false;
        setGame(saved);
        setDraft(pending.current);
        setError(null);
        return true;
      } catch (e) {
        // Tenta de novo na próxima mudança ou ao sair da etapa.
        const unsaved = { ...patch, ...pending.current };
        pending.current = unsaved;
        if (e instanceof DrawWouldBeLost) setAsking({ patch: unsaved, conflict: true });
        else setError((e as Error).message);
        return false;
      } finally {
        sending.current = null;
      }
    }
    // O pedido sai já nesta chamada, sem espera: fechar ou recarregar a página perderia o que não saiu.
    sending.current = send(next);
    return sending.current;
  }, [groupId, game.id, setGame]);

  // Sair do jogo ou do app não pode perder o que foi mudado.
  useEffect(() => {
    const leave = () => document.visibilityState === "hidden" && void flush();
    document.addEventListener("visibilitychange", leave);
    return () => {
      document.removeEventListener("visibilitychange", leave);
      void flush();
    };
  }, [flush]);

  function apply(patch: Patch) {
    pending.current = { ...pending.current, ...patch };
    setDraft((d) => ({ ...d, ...patch }));
    void flush();
  }

  /** O sorteio guardado ainda corresponde ao que está na tela. */
  const upToDate = !!game.drawResult && !discard.current;

  return {
    draft,
    error,
    flush,
    upToDate,
    change: (patch: Patch, losesDraw = true) => (losesDraw && upToDate ? setAsking({ patch, conflict: false }) : apply(patch)),
    asking: asking !== null,
    cancel: () => {
      // Recusou apagar um sorteio que outro admin fez: volta ao que está salvo.
      if (asking?.conflict) {
        pending.current = null;
        setDraft(null);
      }
      setAsking(null);
    },
    confirm: () => {
      discard.current = true;
      if (asking) apply(asking.patch);
      setAsking(null);
    },
  };
}
