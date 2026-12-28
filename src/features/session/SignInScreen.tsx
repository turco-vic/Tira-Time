import { useState } from "react";
import { useSearchParams } from "react-router";
import { session } from "../../data";
import { Button } from "../../ui/controls";
import styles from "./SignInScreen.module.css";

export function SignInScreen() {
  const [params] = useSearchParams();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(params.has("erro") ? "Não foi possível entrar. Tente de novo." : null);

  async function signIn() {
    setBusy(true);
    setError(null);
    try {
      await session.signIn();
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  }

  return (
    <main className={styles.screen}>
      <h1>Tira Time</h1>
      <p>Só quem organiza precisa entrar.</p>
      {error && <p role="alert">{error}</p>}
      <div className={styles.action}>
        <Button variant="primary" disabled={busy} onClick={signIn}>
          Entrar com Google
        </Button>
      </div>
    </main>
  );
}
