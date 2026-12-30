import { useEffect, useRef } from "react";
import { games } from "../../data";
import type { PublicGame } from "../../data/repositories";

const EVERY = 8000;
const HOUR = 3_600_000;

/** No dia do jogo vale a pena perguntar sempre. Num jogo antigo, só ao voltar para a página. */
export const isOn = ({ startsAt }: { startsAt: string }) => {
  const since = Date.now() - new Date(startsAt).getTime();
  return since > -3 * HOUR && since < 12 * HOUR;
};

/** Mantém a página em dia enquanto está à vista. Sem sinal, fica o último placar e tenta de novo. */
export function useLive(slug: string, game: PublicGame | undefined, set: (game: PublicGame) => void) {
  const current = useRef(game);
  current.current = game;
  useEffect(() => {
    let active = true;
    let busy = false;
    const refresh = async () => {
      if (busy || !current.current || document.hidden) return;
      busy = true;
      const next = await games.public(slug).catch(() => null);
      busy = false;
      if (active && next && JSON.stringify(next) !== JSON.stringify(current.current)) set(next);
    };
    const timer = window.setInterval(() => current.current && isOn(current.current) && void refresh(), EVERY);
    const back = () => void refresh();
    document.addEventListener("visibilitychange", back);
    window.addEventListener("online", back);
    return () => {
      active = false;
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", back);
      window.removeEventListener("online", back);
    };
  }, [slug, set]);
}
