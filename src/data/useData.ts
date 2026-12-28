import { useCallback, useEffect, useRef, useState } from "react";

const cache = new Map<string, unknown>();
export const clearCache = () => cache.clear();

type State<T> = { key: string; data?: T; error?: Error };

/**
 * Carrega dados ao abrir a tela. Com cache, mostra na hora o que já foi visto e atualiza por trás.
 * `load` só é chamada de novo quando `key` muda.
 */
export function useData<T>(key: string, load: () => Promise<T>, { cached = true } = {}) {
  const initial = (): State<T> => ({ key, data: cached ? (cache.get(key) as T | undefined) : undefined });
  const [stored, setStored] = useState<State<T>>(initial);
  const state = stored.key === key ? stored : initial();
  const loader = useRef(load);
  loader.current = load;
  const version = useRef(0);

  const set = useCallback(
    (data: T) => {
      version.current++;
      if (cached) cache.set(key, data);
      setStored({ key, data });
    },
    [key, cached],
  );

  useEffect(() => {
    let active = true;
    const started = ++version.current;
    loader.current().then(
      // Se algo foi alterado enquanto carregava, a alteração vale mais.
      (data) => active && version.current === started && set(data),
      (error: Error) => active && version.current === started && setStored((s) => ({ key, data: s.key === key ? s.data : undefined, error })),
    );
    return () => {
      active = false;
    };
  }, [key, set]);

  return { data: state.data, error: state.error, set };
}
