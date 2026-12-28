const KEY = "tiratime:grupo";

/** Último grupo aberto neste aparelho. */
export const lastGroup = {
  get() {
    try {
      return localStorage.getItem(KEY);
    } catch {
      return null;
    }
  },
  set(id: string) {
    try {
      localStorage.setItem(KEY, id);
    } catch {
      /* segue sem lembrar */
    }
  },
};
