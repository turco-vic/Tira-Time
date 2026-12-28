import { useState } from "react";
import { Link, useSearchParams } from "react-router";
import { session } from "../../data";
import { AuthForm, AuthPage, EmailField, PasswordField, useSubmit } from "./AuthForm";
import styles from "./AuthForm.module.css";

const BackToSignIn = () => (
  <Link to="/entrar" replace className={styles.link}>
    Voltar para Entrar
  </Link>
);

export function ForgotPasswordScreen() {
  const [email, setEmail] = useState("");
  const [sent, setSent] = useState(false);
  const { busy, error, run } = useSubmit();

  return (
    <AuthPage title="Esqueci minha senha">
      {sent ? (
        <p role="status">Se houver uma conta com esse email, o link chega em alguns minutos. Confira também o spam.</p>
      ) : (
        <AuthForm action="Enviar link" busy={busy} error={error} onSubmit={() => run(() => session.requestPasswordReset(email).then(() => setSent(true)))}>
          <EmailField value={email} onChange={setEmail} />
        </AuthForm>
      )}
      <BackToSignIn />
    </AuthPage>
  );
}

export function NewPasswordScreen() {
  const [params] = useSearchParams();
  const token = params.get("token") ?? "";
  const [password, setPassword] = useState("");
  const [done, setDone] = useState(false);
  const { busy, error, run } = useSubmit();

  return (
    <AuthPage title="Nova senha">
      {done ? (
        <p role="status">Senha alterada. Entre com a senha nova.</p>
      ) : (
        <AuthForm action="Salvar senha" busy={busy} error={error} onSubmit={() => run(() => session.resetPassword(token, password).then(() => setDone(true)))}>
          <PasswordField isNew value={password} onChange={setPassword} />
        </AuthForm>
      )}
      <BackToSignIn />
    </AuthPage>
  );
}
