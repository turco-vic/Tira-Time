import { useEffect } from "react";
import { useLocation } from "react-router";

let outdated = false;
let touched = false;

/**
 * O app abre do cache e a versão nova chega logo depois. Sem recarregar, a tela antiga conversaria com a API nova.
 * Se ninguém tocou em nada, recarrega na hora. Senão, espera a próxima troca de tela, para não perder o que foi digitado.
 */
export function startUpdates() {
  if (!import.meta.env.PROD || !("serviceWorker" in navigator)) return;
  const { serviceWorker } = navigator;
  const touch = () => (touched = true);
  window.addEventListener("pointerdown", touch, { once: true, capture: true });
  window.addEventListener("keydown", touch, { once: true, capture: true });
  if (serviceWorker.controller) {
    serviceWorker.addEventListener("controllerchange", () => {
      outdated = true;
      if (!touched) window.location.reload();
    });
  }
  window.addEventListener("load", async () => {
    const registration = await serviceWorker.register("/sw.js").catch(() => null);
    // O app instalado pode passar dias aberto em segundo plano.
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "visible") registration?.update().catch(() => {});
    });
  });
}

/** Dentro de um jogo não recarrega: a presença pode estar sendo salva. */
export function UpdateOnNavigate() {
  const { pathname } = useLocation();
  useEffect(() => {
    if (outdated && !/\/jogos\/./.test(pathname)) window.location.reload();
  }, [pathname]);
  return null;
}
