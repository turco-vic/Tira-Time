import { FieldIcon, ListIcon, StackIcon } from "../../ui/icons";
import styles from "./ViewSwitch.module.css";

export type View = "field" | "list" | "stacked";

const options = [
  { id: "field", label: "Campo", icon: <FieldIcon /> },
  { id: "list", label: "Lista", icon: <ListIcon /> },
  { id: "stacked", label: "Empilhados", icon: <StackIcon /> },
] as const;

const KEY = "tiratime:visualizacao";

/** Preferência deste aparelho. Sem armazenamento (aba privada), só não lembra. */
export function savedView(): View {
  try {
    const saved = localStorage.getItem(KEY);
    return options.find((o) => o.id === saved)?.id ?? "field";
  } catch {
    return "field";
  }
}

export function saveView(view: View) {
  try {
    localStorage.setItem(KEY, view);
  } catch {
    /* segue sem lembrar */
  }
}

export function ViewSwitch({ value, onChange }: { value: View; onChange: (view: View) => void }) {
  return (
    <div className={styles.bar} role="group" aria-label="Visualização">
      {options.map((o) => (
        <button key={o.id} type="button" aria-label={o.label} aria-pressed={o.id === value} onClick={() => onChange(o.id)}>
          {o.icon}
        </button>
      ))}
    </div>
  );
}
