import { copyText } from "../../ui/copyText";

/** No celular, o menu de compartilhar do aparelho. No computador, ou sem suporte, o arquivo é baixado. */
const onPhone = () => window.matchMedia("(pointer: coarse)").matches;
export const canShareFiles = () =>
  !!navigator.canShare && onPhone() && navigator.canShare({ files: [new File([], "times.png", { type: "image/png" })] });
export const canShareLink = () => !!navigator.share && onPhone();

/** No iPhone, imagem com texto junto chega ao WhatsApp só como texto. Lá, o link vai em outro envio. */
export const isApple = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);

/** Fechou o menu sem escolher: não é erro. */
const cancelled = (error: unknown) => (error as Error).name === "AbortError";

/** `text` vai como legenda da imagem, onde o link fica clicável. */
export async function shareFile(file: File, text: string): Promise<void> {
  if (canShareFiles()) {
    const withText = { files: [file], text };
    try {
      await navigator.share(!isApple() && navigator.canShare(withText) ? withText : { files: [file] });
      return;
    } catch (error) {
      if (cancelled(error)) return;
    }
  }
  const url = URL.createObjectURL(file);
  const link = document.createElement("a");
  link.href = url;
  link.download = file.name;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

/** Abre o menu de compartilhar com o texto ou, sem ele, copia só o link. */
export async function shareLink(text: string, url: string): Promise<"shared" | "copied" | "failed"> {
  if (canShareLink()) {
    try {
      await navigator.share({ text });
      return "shared";
    } catch (error) {
      if (cancelled(error)) return "shared";
    }
  }
  return (await copyText(url)) ? "copied" : "failed";
}
