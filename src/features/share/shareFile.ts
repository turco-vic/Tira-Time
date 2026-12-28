/** No celular, o menu de compartilhar do aparelho. No computador, ou sem suporte, o arquivo é baixado. */
export const canShareFiles = () => {
  if (!navigator.canShare || !window.matchMedia("(pointer: coarse)").matches) return false;
  return navigator.canShare({ files: [new File([], "times.png", { type: "image/png" })] });
};

export async function shareFile(file: File): Promise<void> {
  if (canShareFiles()) {
    try {
      await navigator.share({ files: [file] });
      return;
    } catch (error) {
      // Fechou o menu sem escolher: não é erro.
      if ((error as Error).name === "AbortError") return;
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
