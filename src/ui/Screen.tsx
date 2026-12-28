import type { ReactNode } from "react";
import { Link } from "react-router";
import { ChevronLeftIcon } from "./icons";
import styles from "./Screen.module.css";

type Props = { title?: string; back?: { to: string; label: string }; top?: ReactNode; children?: ReactNode };

export function Screen({ title, back, top, children }: Props) {
  return (
    <main className={styles.screen}>
      {back && <BackLink {...back} />}
      {top}
      {title && <h1 className={styles.title}>{title}</h1>}
      {children}
    </main>
  );
}

export const BackLink = ({ to, label }: { to: string; label: string }) => (
  <Link to={to} relative="path" replace className={styles.back}>
    <ChevronLeftIcon />
    {label}
  </Link>
);

/** Enquanto carrega, ou quando não deu para carregar. */
export function Status({ error }: { error?: Error }) {
  return (
    <main className={styles.screen}>
      <p className={error ? styles.error : styles.loading} role={error ? "alert" : "status"}>
        {error ? error.message : "Carregando"}
      </p>
    </main>
  );
}
