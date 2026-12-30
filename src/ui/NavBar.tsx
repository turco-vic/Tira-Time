import { NavLink } from "react-router";
import { CalendarIcon, PeopleIcon, ShieldIcon } from "./icons";
import styles from "./NavBar.module.css";

const items = [
  { to: "jogadores", label: "Jogadores", icon: <PeopleIcon /> },
  { to: "jogos", label: "Peladas", icon: <CalendarIcon /> },
  { to: "grupo", label: "Grupo", icon: <ShieldIcon /> },
];

export function NavBar({ groupId }: { groupId: string }) {
  return (
    <nav className={styles.bar} aria-label="Principal">
      {items.map((item) => (
        <NavLink key={item.to} to={`/g/${groupId}/${item.to}`} className={({ isActive }) => (isActive ? `${styles.item} ${styles.active}` : styles.item!)}>
          {item.icon}
          {item.label}
        </NavLink>
      ))}
    </nav>
  );
}
