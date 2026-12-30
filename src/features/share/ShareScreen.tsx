import { useEffect, useState } from "react";
import { Navigate } from "react-router";
import { useGroup } from "../../app/GroupLayout";
import { formatGameDate, toInputs } from "../../domain/formatDate";
import { groupTitle, viewTeam } from "../../domain/overall";
import { CAPTION_LIMIT, shareText } from "../../domain/shareText";
import { reserveName, shownName, shownPlayers } from "../../domain/playerNames";
import { reserveTeam } from "../../domain/swap";
import type { DrawResult } from "../../domain/types";
import { ActionBar, Button, Segmented } from "../../ui/controls";
import { copyText } from "../../ui/copyText";
import { EyeIcon, EyeOffIcon } from "../../ui/icons";
import { BackLink, Screen } from "../../ui/Screen";
import { useGame } from "../games/GameLayout";
import { outsideTeams } from "../teams/useTeams";
import { canShareFiles, canShareLink, isApple, shareFile, shareLink } from "./shareFile";
import styles from "./ShareScreen.module.css";
import { saveChoice, savedChoice, type TextChoice } from "./textChoice";
import { renderTeamsImage, type ImageFormat, type ImageTheme } from "./teamsImage";

export function ShareScreen() {
  const { game } = useGame();
  return game.drawResult ? <Share result={game.drawResult} /> : <Navigate to="../presenca" replace />;
}

function Share({ result }: { result: DrawResult }) {
  const { group, sport } = useGroup();
  const { game } = useGame();
  const { config } = sport;
  const [format, setFormat] = useState<ImageFormat>("field");
  const [theme, setTheme] = useState<ImageTheme>("light");
  const [choice, setChoice] = useState<TextChoice>(savedChoice);
  const [showOverall, setShowOverall] = useState(false);
  const [image, setImage] = useState<{ file: File; url: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState<"text" | "link" | null>(null);
  const url = `${window.location.origin}/j/${game.publicSlug}`;
  const text = shareText({
    config,
    formation: game.formation,
    result,
    names: new Map(game.players.map((p) => [p.id, shownName(p)])),
    title: group.name,
    startsAt: game.startsAt,
    location: game.location,
    mapUrl: game.mapUrl,
    url,
    withTeams: choice === "full",
  });
  const link = `${window.location.host}/j/${game.publicSlug}`;

  // A imagem fica pronta antes do toque: o iPhone só abre o menu de compartilhar logo depois dele.
  useEffect(() => {
    let active = true;
    let url: string | undefined;
    const players = shownPlayers(game.players);
    setImage(null);
    setError(null);
    renderTeamsImage({
      format,
      theme,
      showOverall,
      groupName: group.name,
      date: formatGameDate(game.startsAt),
      location: game.location,
      field: config.fieldTypes.find((f) => f.id === game.fieldTypeId)!,
      teams: result.teams.map((team) => viewTeam(config, game.formation, team, players)),
      fixed: { title: groupTitle(config), people: outsideTeams(config, players, result.fixed ?? [], config.rotatingPositionId) },
      reserves: outsideTeams(config, players, result.reserves).map((r) => ({
        ...r,
        name: reserveName(r.name, result.teams[reserveTeam(result, r.id) ?? -1]?.name),
      })),
      link,
    }).then(
      (blob) => {
        if (!active) return;
        const file = new File([blob], `times-${toInputs(game.startsAt).date}.png`, { type: "image/png" });
        url = URL.createObjectURL(file);
        setImage({ file, url });
      },
      (e: Error) => active && setError(e.message),
    );
    return () => {
      active = false;
      if (url) URL.revokeObjectURL(url);
    };
  }, [format, theme, showOverall, game, result, group.name, config, link]);

  async function copy() {
    if (await copyText(text)) setCopied("text");
    else setError("Não foi possível copiar.");
  }

  async function sendLink() {
    const outcome = await shareLink(text, url);
    if (outcome === "copied") setCopied("link");
    if (outcome === "failed") setError("Não foi possível copiar.");
  }

  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(null), 2500);
    return () => clearTimeout(timer);
  }, [copied]);

  return (
    <Screen top={<BackLink to="../times" label="Times" />}>
      <div className={styles.controls}>
        <Segmented
          label="Formato"
          value={format}
          options={[
            { id: "field", label: "Campo" },
            { id: "list", label: "Lista" },
          ]}
          onChange={setFormat}
        />
        <Segmented
          label="Cores"
          value={theme}
          options={[
            { id: "light", label: "Claro" },
            { id: "dark", label: "Escuro" },
          ]}
          onChange={setTheme}
        />
        <button type="button" className={styles.eye} aria-label="Mostrar overall" aria-pressed={showOverall} onClick={() => setShowOverall(!showOverall)}>
          {showOverall ? <EyeIcon /> : <EyeOffIcon />}
        </button>
      </div>
      <div className={styles.link}>
        <a href={url} target="_blank" rel="noreferrer">
          {link}
        </a>
        <button type="button" onClick={sendLink}>
          <span aria-live="polite">{copied === "link" ? "Copiado" : canShareLink() ? "Enviar link" : "Copiar link"}</span>
        </button>
      </div>
      <div className={styles.preview} aria-busy={!image}>
        {image && <img src={image.url} alt={`Prévia da imagem com os times, ${showOverall ? "com" : "sem"} overall`} />}
      </div>
      <section className={styles.text}>
        <h2>Texto</h2>
        <Segmented
          label="Conteúdo do texto"
          value={choice}
          options={[
            { id: "full", label: "Com os times" },
            { id: "short", label: "Sem os times" },
          ]}
          onChange={(next) => {
            setChoice(next);
            saveChoice(next);
          }}
        />
        <p className={styles.hint}>
          {!canShareFiles()
            ? "Use Copiar texto e cole na conversa."
            : isApple()
              ? "No iPhone a imagem vai sozinha. Toque em Enviar link para mandar este texto."
              : "Vai como legenda da imagem."}
          {canShareFiles() && !isApple() && text.length > CAPTION_LIMIT && " É longo e o WhatsApp pode cortar o final: mande também por Enviar link."}
        </p>
        <p className={styles.message}>
          {text.split(/\*(.+?)\*/).map((part, i) => (i % 2 ? <b key={i}>{part}</b> : part))}
        </p>
      </section>
      <ActionBar error={error}>
        <Button onClick={copy}>
          <span aria-live="polite">{copied === "text" ? "Copiado" : "Copiar texto"}</span>
        </Button>
        <Button variant="primary" disabled={!image} onClick={() => image && shareFile(image.file, text)}>
          {canShareFiles() ? "Compartilhar" : "Baixar imagem"}
        </Button>
      </ActionBar>
    </Screen>
  );
}
