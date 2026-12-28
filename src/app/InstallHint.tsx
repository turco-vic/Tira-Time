import { useState } from "react";
import { CloseIcon } from "../ui/icons";
import { dismissInstallHint, shouldShowInstallHint } from "./installHintState";
import styles from "./InstallHint.module.css";

export function InstallHint() {
  const [visible, setVisible] = useState(shouldShowInstallHint);
  if (!visible) return null;

  function close() {
    dismissInstallHint();
    setVisible(false);
  }

  return (
    <aside className={styles.hint} aria-label="Instalar o app">
      <p>Instale: Compartilhar &gt; Adicionar à Tela de Início</p>
      <button type="button" aria-label="Fechar dica" onClick={close}>
        <CloseIcon />
      </button>
    </aside>
  );
}
