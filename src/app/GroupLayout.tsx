import { createContext, useContext, useEffect } from "react";
import { Link, Navigate, Outlet, useParams } from "react-router";
import { groups, session } from "../data";
import { NotSignedIn, type Group, type Sport } from "../data/repositories";
import { useData } from "../data/useData";
import { ChevronDownIcon } from "../ui/icons";
import { NavBar } from "../ui/NavBar";
import { Screen, Status } from "../ui/Screen";
import { lastGroup } from "./lastGroup";
import styles from "./GroupLayout.module.css";

type Context = { group: Group; sport: Sport };
const GroupContext = createContext<Context | null>(null);

export function useGroup(): Context {
  const value = useContext(GroupContext);
  if (!value) throw new Error("useGroup fora de GroupLayout");
  return value;
}

export function RequireUser() {
  const { data, error } = useData("me", session.me);
  if (error instanceof NotSignedIn) return <Navigate to="/entrar" replace />;
  if (!data) return <Status error={error} />;
  return <Outlet />;
}

export function Home() {
  const { data, error } = useData("groups", groups.list);
  if (!data) return <Status error={error} />;
  const target = data.find((g) => g.id === lastGroup.get()) ?? data[0];
  return <Navigate to={target ? `/g/${target.id}/jogos` : "/grupos/novo"} replace />;
}

export function GroupLayout() {
  const { groupId = "" } = useParams();
  const list = useData("groups", groups.list);
  const sports = useData("sports", groups.sports);
  const group = list.data?.find((g) => g.id === groupId);
  const sport = sports.data?.find((s) => s.id === group?.sportId);

  useEffect(() => {
    if (group) lastGroup.set(group.id);
  }, [group]);

  if (list.data && !group) {
    return (
      <Screen title="Grupo não encontrado">
        <Link to="/grupos">Ver meus grupos</Link>
      </Screen>
    );
  }
  if (!group || !sport) return <Status error={list.error ?? sports.error} />;
  return (
    <GroupContext value={{ group, sport }}>
      <Outlet key={group.id} />
      <NavBar groupId={group.id} />
    </GroupContext>
  );
}

/** Nome do grupo no topo. Tocar nele troca de grupo. */
export function GroupSwitch() {
  const { group } = useGroup();
  return (
    <Link to="/grupos" className={styles.switch} aria-label={`${group.name}. Trocar de grupo`}>
      <span>{group.name}</span>
      <ChevronDownIcon />
    </Link>
  );
}
