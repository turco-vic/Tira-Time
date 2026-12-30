/** O WhatsApp leria estes caracteres como formatação ou como fim do link. */
const encode = (text: string) => encodeURIComponent(text).replace(/[!'()*_~]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);

/** Link do mapa: o informado ou, sem ele, uma busca do Google Maps pelo nome do local. */
export function mapLink(location: string | null | undefined, mapUrl?: string | null): string | null {
  if (mapUrl) return mapUrl;
  const place = location?.trim();
  return place ? `https://www.google.com/maps/search/?api=1&query=${encode(place)}` : null;
}

const HOSTS = [/^(www\.|maps\.)?google\.com?(\.[a-z]{2})?$/, /^maps\.app\.goo\.gl$/, /^goo\.gl$/, /^share\.google$/, /^g\.co$/, /^(www\.|ul\.)?waze\.com$/];

/** Tira o link do Google Maps ou do Waze do texto colado, que às vezes vem com o nome do lugar junto. Nulo se não houver. */
export function findMapUrl(text: string): string | null {
  const links = text.match(/https?:\/\/\S+/gi) ?? (/^\S+\.\S+\/\S*$/.test(text.trim()) ? [`https://${text.trim()}`] : []);
  for (const link of links) {
    try {
      const url = new URL(link);
      if (HOSTS.some((host) => host.test(url.hostname)) && !url.username && !url.port) return url.href.replace(/^http:/, "https:");
    } catch {
      /* não é um link */
    }
  }
  return null;
}
