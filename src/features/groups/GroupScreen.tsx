import { useState } from "react";
import { Link, useNavigate } from "react-router";
import { useGroup } from "../../app/GroupLayout";
import { groups, session } from "../../data";
import { clearCache, useData } from "../../data/useData";
import { Button, Section } from "../../ui/controls";
import { CheckIcon } from "../../ui/icons";
import { Screen } from "../../ui/Screen";
import styles from "./Groups.module.css";

/** Aba Grupo: o grupo atual, a troca de grupo e a conta. */
export function GroupScreen() {
  const { group } = useGroup();
  const { data: all } = useData("groups", groups.list);
  const { data: me } = useData("me", session.me);
  const navigate = useNavigate();
  const [failed, setFailed] = useState<string | null>(null);

  async function signOut() {
    try {
      await session.signOut();
      clearCache();
      navigate("/entrar", { replace: true });
    } catch (e) {
      setFailed((e as Error).message);
    }
  }

  return (
    <Screen title={group.name}>
      <Section title="Seus grupos">
        <ul className={styles.list}>
          {(all ?? [group]).map((g) => (
            <li key={g.id}>
              <Link to={`/g/${g.id}/jogos`} aria-current={g.id === group.id || undefined}>
                {g.name}
                {g.id === group.id && <CheckIcon />}
              </Link>
            </li>
          ))}
        </ul>
        <Link to="/grupos/novo" className={styles.create}>
          Criar grupo
        </Link>
      </Section>

      <Section title="Conta">
        {me && (
          <p className={styles.account}>
            {me.name}
            <span>{me.email}</span>
          </p>
        )}
        {failed && <p role="alert">{failed}</p>}
        <div className={styles.submit}>
          <Button onClick={signOut}>Sair da conta</Button>
        </div>
      </Section>
    </Screen>
  );
}
