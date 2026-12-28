const KEY = "tiratime:dica-instalar";

/** Só no iPhone, fora do app instalado e enquanto não for fechada. */
export function shouldShowInstallHint(): boolean {
  const installed =
    window.matchMedia("(display-mode: standalone)").matches || (navigator as { standalone?: boolean }).standalone === true;
  if (installed || !/iPhone/.test(navigator.userAgent)) return false;
  try {
    return localStorage.getItem(KEY) === null;
  } catch {
    return false; // sem armazenamento não dá para lembrar que foi fechada
  }
}

export function dismissInstallHint() {
  try {
    localStorage.setItem(KEY, "fechada");
  } catch {
    /* segue sem lembrar */
  }
}
