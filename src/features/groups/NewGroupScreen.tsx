import { useState, type FormEvent } from "react";
import { useNavigate } from "react-router";
import { lastGroup } from "../../app/lastGroup";
import { groups } from "../../data";
import { useData } from "../../data/useData";
import { Button, Labeled, Segmented } from "../../ui/controls";
import { Screen, Status } from "../../ui/Screen";
import styles from "./Groups.module.css";

export function NewGroupScreen() {
  const list = useData("groups", groups.list);
  const { data: sports, error } = useData("sports", groups.sports);
  const navigate = useNavigate();
  const [name, setName] = useState("");
  const [chosen, setChosen] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState<string | null>(null);
  if (!sports || !list.data) return <Status error={error ?? list.error} />;
  const current = list.data.find((g) => g.id === lastGroup.get()) ?? list.data[0];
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
    <Screen title="Novo grupo" back={current && { to: `/g/${current.id}/grupo`, label: "Grupo" }}>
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
