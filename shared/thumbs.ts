export type ThumbSource = { url?: string; width?: number; height?: number };

const THUMB_SIZES = /(default|mqdefault|hqdefault|sddefault|maxresdefault|hq720)\.jpg/i;

/** Mantener el vídeo de la miniatura original, incluso si cambia el ID de reproducción. */
export function videoThumbBase(thumb: string, id: string): string | undefined {
  const match = thumb?.match(/^https?:\/\/(?:(?:i\d*|img)\.ytimg\.com|img\.youtube\.com)\/vi(?:_webp)?\/([\w-]{11})\//i);
  const videoId = match?.[1] || (!thumb && /^[\w-]{11}$/.test(id) ? id : undefined);
  // Las carátulas cuadradas de YouTube Music se conservan sin modificaciones.
  if (videoId) return `https://i.ytimg.com/vi/${videoId}/`;
}

/**
 * Elige la miniatura más pequeña que siga viéndose bien (>= 320px de ancho).
 * YouTube suele devolver 1280x720 (hq720, ~240 KB) como última entrada; para
 * tarjetas y listas eso es hasta 20 veces más pesado de lo necesario.
 */
export function pickThumb(sources?: ThumbSource[] | null, minWidth = 320): string {
  const list = (sources || []).filter((s): s is ThumbSource & { url: string } => !!s?.url);
  if (!list.length) return "";

  const byWidth = [...list].sort((a, b) => (a.width || 0) - (b.width || 0));
  const picked = byWidth.find((s) => (s.width || 0) >= minWidth) || byWidth[byWidth.length - 1];
  return picked.url;
}

/** Reescribe URLs de miniaturas de YouTube a un tamaño concreto (por defecto 320x180). */
export function smallThumbUrl(url?: string, size: "mqdefault" | "hqdefault" = "mqdefault"): string {
  if (!url) return "";
  return url.replace(THUMB_SIZES, `${size}.jpg`);
}
