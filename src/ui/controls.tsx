import { useEffect, useRef, type ButtonHTMLAttributes, type ReactNode } from "react";
import styles from "./controls.module.css";

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & { variant?: "primary" | "outline" | "text" };

export const Button = ({ variant = "outline", type = "button", ...props }: ButtonProps) => (
  <button type={type} className={`${styles.button} ${styles[variant]}`} {...props} />
);

/** Fixo acima da barra de navegação. */
export function ActionBar({ error, children }: { error?: string | null; children: ReactNode }) {
  return (
    <div className={styles.actions}>
      {error && (
        <p className={styles.error} role="alert">
          {error}
        </p>
      )}
      <div className={styles.row}>{children}</div>
    </div>
  );
}

type Option<T extends string> = { id: T; label: string };

/** Escolha única em pílula. */
export function Segmented<T extends string>(props: { label: string; options: Option<T>[]; value: T; onChange: (id: T) => void }) {
  return (
    <div className={styles.segmented} role="group" aria-label={props.label}>
      {props.options.map((o) => (
        <button key={o.id} type="button" aria-pressed={o.id === props.value} onClick={() => props.onChange(o.id)}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function Stepper(props: { label: string; value: number; min: number; max: number; onChange: (value: number) => void }) {
  const { label, value, min, max, onChange } = props;
  return (
    <div className={styles.stepper} role="group" aria-label={label}>
      <span>{label}</span>
      <button type="button" aria-label="Menos" disabled={value <= min} onClick={() => onChange(value - 1)}>
        −
      </button>
      <output>{value}</output>
      <button type="button" aria-label="Mais" disabled={value >= max} onClick={() => onChange(value + 1)}>
        +
      </button>
    </div>
  );
}

export function Chips<T extends string>(props: { label: string; options: Option<T>[]; selected: T[]; onToggle: (id: T) => void }) {
  return (
    <div className={styles.chips} role="group" aria-label={props.label}>
      {props.options.map((o) => (
        <button key={o.id} type="button" aria-pressed={props.selected.includes(o.id)} onClick={() => props.onToggle(o.id)}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function Labeled({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className={styles.labeled}>
      <span>{label}</span>
      {children}
    </label>
  );
}

export function Section({ title, id, children }: { title: string; id?: string; children: ReactNode }) {
  return (
    <section id={id} className={styles.section}>
      <h2>{title}</h2>
      {children}
    </section>
  );
}

export function Dialog({ label, onCancel, children }: { label: string; onCancel: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current;
    dialog?.showModal();
    return () => dialog?.close();
  }, []);
  return (
    <dialog
      ref={ref}
      className={styles.dialog}
      aria-label={label}
      onCancel={(e) => {
        e.preventDefault();
        onCancel();
      }}
    >
      {children}
    </dialog>
  );
}

export function Confirm(props: { title: string; detail?: string; action: string; onConfirm: () => void; onCancel: () => void }) {
  return (
    <Dialog label={props.title} onCancel={props.onCancel}>
      <h2>{props.title}</h2>
      {props.detail && <p>{props.detail}</p>}
      <div className={styles.row}>
        <Button onClick={props.onCancel}>Cancelar</Button>
        <Button variant="primary" onClick={props.onConfirm}>
          {props.action}
        </Button>
      </div>
    </Dialog>
  );
}
