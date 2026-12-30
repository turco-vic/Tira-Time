const KEY = "tiratime:texto";

export type TextChoice = "full" | "short";

/** A última escolha feita neste aparelho. */
export function savedChoice(): TextChoice {
  try {
    return localStorage.getItem(KEY) === "short" ? "short" : "full";
  } catch {
    return "full";
  }
}

export function saveChoice(choice: TextChoice) {
  try {
    localStorage.setItem(KEY, choice);
  } catch {
    /* segue sem lembrar */
  }
}
