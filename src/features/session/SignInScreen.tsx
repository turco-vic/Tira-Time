import { useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router";
import { session } from "../../data";
import { clearCache, useData } from "../../data/useData";
import { Labeled } from "../../ui/controls";
import { AuthForm, AuthPage, EmailField, PasswordField, useSubmit } from "./AuthForm";
import styles from "./AuthForm.module.css";
import { GoogleIcon } from "./GoogleIcon";

function useEnter() {
  const navigate = useNavigate();
  return () => {
    clearCache();
    navigate("/", { replace: true });
  };
}

function WithGoogle() {
  const { busy, error, run } = useSubmit();
  return (
    <>
      <p className={styles.or}>ou</p>
      <button type="button" className={styles.google} aria-label="Entrar com Google" disabled={busy} onClick={() => run(session.signInWithGoogle)}>
        <GoogleIcon />
      </button>
      {error && <p role="alert">{error}</p>}
    </>
  );
}

export function SignInScreen() {
  const [params] = useSearchParams();
  const { data: options } = useData("auth-options", session.options);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const { busy, error, run } = useSubmit();
  const enter = useEnter();
  const googleFailed = params.has("erro") && !busy ? "Não foi possível entrar com o Google. Tente de novo." : null;

  return (
    <AuthPage title="Entrar">
      <AuthForm action="Entrar" busy={busy} error={error ?? googleFailed} onSubmit={() => run(() => session.signIn({ email, password }).then(enter))}>
        <EmailField value={email} onChange={setEmail} />
        <PasswordField value={password} onChange={setPassword} />
        {options?.passwordReset && (
          <Link to="/esqueci-senha" className={`${styles.link} ${styles.forgot}`}>
            Esqueci minha senha
          </Link>
        )}
      </AuthForm>
      <WithGoogle />
      <Link to="/criar-conta" replace className={styles.link}>
        Criar conta
      </Link>
    </AuthPage>
  );
}

export function SignUpScreen() {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const { busy, error, run } = useSubmit();
  const enter = useEnter();

  return (
    <AuthPage title="Criar conta">
      <AuthForm action="Criar conta" busy={busy} error={error} onSubmit={() => run(() => session.signUp({ name: name.trim(), email, password }).then(enter))}>
        <Labeled label="Nome">
          <input name="name" autoComplete="name" autoCapitalize="words" required maxLength={60} value={name} onChange={(e) => setName(e.target.value)} />
        </Labeled>
        <EmailField value={email} onChange={setEmail} />
        <PasswordField isNew value={password} onChange={setPassword} />
      </AuthForm>
      <WithGoogle />
      <Link to="/entrar" replace className={styles.link}>
        Já tenho conta
      </Link>
    </AuthPage>
  );
}
