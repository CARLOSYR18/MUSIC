import { useEffect, useState } from "react";
import { videoThumbBase } from "../shared/thumbs";

type Artwork = { src: string; ratio: number; width: number };
const qualities = ["maxresdefault", "hq720", "sddefault", "hqdefault"];

export function usePlayerArtwork(track: { id: string; thumb: string } | undefined, large: boolean) {
  const base = track && videoThumbBase(track.thumb, track.id);
  const [ready, setReady] = useState<Artwork & { base: string }>();

  useEffect(() => {
    if (!large || !base || ready?.base === base) return;
    // Las URLs de búsqueda llevan parámetros de tamaño. Pedir cada versión
    // directamente y conservar la miniatura visible hasta que cargue.
    const image = new Image();
    image.referrerPolicy = "no-referrer";
    image.decoding = "async";
    let index = 0;
    const next = () => {
      if (index < qualities.length) image.src = base + qualities[index++] + ".jpg";
    };
    image.onerror = next;
    image.onload = () => {
      const { naturalWidth: width, naturalHeight: height } = image;
      // Una resolución inexistente puede devolver una imagen genérica de 120 × 90.
      if (width < 480 || !height) return next();
      setReady({ base, src: image.src, width, ratio: width / height });
    };
    next();
    return () => {
      image.onload = null;
      image.onerror = null;
    };
  }, [large, base, ready?.base]);

  if (base && ready?.base === base) return ready;
  return {
    src: base ? base + "mqdefault.jpg" : track?.thumb || "",
    ratio: base ? 16 / 9 : 1,
    width: undefined,
  };
}
