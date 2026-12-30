import { useEffect, useState } from "react";

const two = (n: number) => String(n).padStart(2, "0");

/** O tempo da partida, contado desde que ela começou. */
export function Clock({ startedAt, minutes }: { startedAt: string; minutes: number }) {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);
  // O relógio de quem acompanha pode estar um pouco atrás do de quem marca.
  const seconds = Math.max(0, Math.floor((now - Date.parse(startedAt)) / 1000));
  if (seconds >= minutes * 60) return <span role="status">Fim dos {minutes} min</span>;
  return (
    <span>
      {two(Math.floor(seconds / 60))}:{two(seconds % 60)} de {minutes} min
    </span>
  );
}
