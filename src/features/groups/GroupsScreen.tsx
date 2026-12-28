import { useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router";
import { lastGroup } from "../../app/lastGroup";
import { groups, session } from "../../data";
import { clearCache, useData } from "../../data/useData";
import { Button, Labeled, Segmented } from "../../ui/controls";
import { CheckIcon } from "../../ui/icons";
import { Screen, Status } from "../../ui/Screen";
import styles from "./GroupsScreen.module.css";

export function GroupsScreen() {
  const { data, error } = useData("groups", groups.list);
  const navigate = useNavigate();
  const [failed, setFailed] = useState<string | null>(null);
  if (!data) return <Status error={error} />;
  const current = lastGroup.get();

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
    <Screen title="Grupos">
      <ul className={styles.list}>
        {data.map((g) => (
          <li key={g.id}>
            <Link to={`/g/${g.id}/jogos`} aria-current={g.id === current || undefined}>
              {g.name}
              {g.id === current && <CheckIcon />}
            </Link>
          </li>
        ))}
      </ul>
      <Link to="/grupos/novo" className={styles.create}>
        Criar grupo
      </Link>
      {failed && <p role="alert">{failed}</p>}
      <Button variant="text" onClick={signOut}>
        Sair da conta
      </Button>
    </Screen>
  );
}

export function NewGroupScreen() {
  const list = useData("groups", groups.list);
  const { data: sports, error } = useData("sports", groups.sports);
  const navigate = useNavigate();
  const [name, setName] = useState("");
  const [chosen, setChosen] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState<string | null>(null);
  if (!sports || !list.data) return <Status error={error ?? list.error} />;
  const sportId = chosen ?? sports[0]?.id ?? "";

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setFailed(null);
    try {
      const group = await groups.create({ name, sportId });
      list.set([...(list.data ?? []), group]);
      navigate(`/g/${group.id}/jogadores`, { replace: true });
    } catch (e) {
      setFailed((e as Error).message);
      setBusy(false);
    }
  }

  return (
    <Screen title="Novo grupo" back={list.data.length ? { to: "/grupos", label: "Grupos" } : undefined}>
      <form className={styles.form} onSubmit={submit}>
        <Labeled label="Nome">
          <input value={name} maxLength={60} autoComplete="off" onChange={(e) => setName(e.target.value)} />
        </Labeled>
        {sports.length > 1 && (
          <Segmented label="Esporte" value={sportId} onChange={setChosen} options={sports.map((s) => ({ id: s.id, label: s.name }))} />
        )}
        {failed && <p role="alert">{failed}</p>}
        <div className={styles.submit}>
          <Button type="submit" variant="primary" disabled={busy || !name.trim()}>
            Criar grupo
          </Button>
        </div>
      </form>
    </Screen>
  );
}
