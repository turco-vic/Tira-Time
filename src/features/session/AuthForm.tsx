import { useState, type FormEvent, type ReactNode } from "react";
import { Button, Labeled } from "../../ui/controls";
import styles from "./AuthForm.module.css";

export const MIN_PASSWORD = 8;

export function AuthPage({ title, children }: { title: string; children: ReactNode }) {
  return (
    <main className={styles.page}>
      <p className={styles.brand}>Tira Time</p>
      <h1>{title}</h1>
      {children}
    </main>
  );
}

type FormProps = { action: string; error: string | null; busy: boolean; onSubmit: () => void; children: ReactNode };

export function AuthForm({ action, error, busy, onSubmit, children }: FormProps) {
  return (
    <form
      className={styles.form}
      onSubmit={(e: FormEvent) => {
        e.preventDefault();
        onSubmit();
      }}
    >
      {children}
      {error && <p role="alert">{error}</p>}
      <div className={styles.submit}>
        <Button type="submit" variant="primary" disabled={busy}>
          {action}
        </Button>
      </div>
    </form>
  );
}

type FieldProps = { value: string; onChange: (value: string) => void };

export const EmailField = ({ value, onChange }: FieldProps) => (
  <Labeled label="Email">
    <input type="email" name="email" autoComplete="email" required value={value} onChange={(e) => onChange(e.target.value)} />
  </Labeled>
);

/** `isNew`: senha sendo criada. Mostra o mínimo e deixa o celular sugerir uma. */
export function PasswordField({ value, onChange, isNew = false }: FieldProps & { isNew?: boolean }) {
  const [visible, setVisible] = useState(false);
  return (
    <div className={styles.password}>
      <Labeled label={isNew ? `Senha (mínimo de ${MIN_PASSWORD} caracteres)` : "Senha"}>
        <input
          type={visible ? "text" : "password"}
          name="password"
          autoComplete={isNew ? "new-password" : "current-password"}
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          required
          minLength={isNew ? MIN_PASSWORD : undefined}
          maxLength={128}
          value={value}
          onChange={(e) => onChange(e.target.value)}
        />
      </Labeled>
      <button type="button" aria-label={visible ? "Ocultar senha" : "Mostrar senha"} onClick={() => setVisible(!visible)}>
        {visible ? "Ocultar" : "Mostrar"}
      </button>
    </div>
  );
}

/** Envia, guarda o erro e bloqueia o botão enquanto espera. */
export function useSubmit() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function run(action: () => Promise<void>) {
    setBusy(true);
    setError(null);
    try {
      await action();
    } catch (e) {
      setError((e as Error).message);
    }
    setBusy(false);
  }
  return { busy, error, setError, run };
}
