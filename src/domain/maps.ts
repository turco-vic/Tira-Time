/** O WhatsApp leria estes caracteres como formatação ou como fim do link. */
const encode = (text: string) => encodeURIComponent(text).replace(/[!'()*_~]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);

/** Link do mapa: o informado ou, sem ele, uma busca do Google Maps pelo nome do local. */
export function mapLink(location: string | null | undefined, mapUrl?: string | null): string | null {
  if (mapUrl) return mapUrl;
  const place = location?.trim();
  return place ? `https://www.google.com/maps/search/?api=1&query=${encode(place)}` : null;
}
