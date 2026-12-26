import { useLayoutEffect, useRef, type ReactNode } from "react";
import "./search.css";

type Kind = "artist" | "albums" | "tracks" | "profile";

// Si las canciones llegan primero, suavizar su desplazamiento al conocer el
// número de álbumes (incluidas las búsquedas que solo devuelven canciones).
export function ArtistArea({ pending, children }: { pending: boolean; children: ReactNode }) {
  const area = useRef<HTMLDivElement>(null);
  const previousHeight = useRef<number | null>(null);
  useLayoutEffect(() => {
    const el = area.current;
    if (!el) return;
    if (pending) {
      previousHeight.current = el.offsetHeight;
      return;
    }
    const from = previousHeight.current;
    previousHeight.current = null;
    if (from === null || !el.animate || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const to = el.offsetHeight;
    if (from === to) return;
    const animation = el.animate(
      [{ height: `${from}px`, overflow: "clip" }, { height: `${to}px`, overflow: "clip" }],
      { duration: 240, easing: "ease-out" }
    );
    return () => animation.cancel();
  }, [pending]);
  return <div className="search-artist-area" ref={area}>{children}</div>;
}

export function SearchPlaceholder({ kind }: { kind: Kind }) {
  if (kind === "profile") {
    return (
      <div className="artist-layout" role="status">
        <span className="search-status">Buscando artista</span>
        <div className="artist-content" aria-hidden="true">
          <div className="artist-hero placeholder" />
          <SearchPlaceholder kind="tracks" />
        </div>
      </div>
    );
  }

  if (kind === "artist") {
    return (
      <div className="artist-result placeholder-artist" aria-hidden="true">
        <span className="artist-result-avatar placeholder" />
        <div className="placeholder-text"><span className="placeholder" /><span className="placeholder" /></div>
        <span className="artist-result-play placeholder" />
      </div>
    );
  }

  const albums = kind === "albums";
  return (
    <div aria-hidden="true" className={albums ? "search-discography" : undefined}>
      <div className="placeholder placeholder-heading" />
      <div className={albums ? "albums placeholder-albums" : "tracks"}>
        {Array.from({ length: albums ? 10 : 5 }, (_, i) => (
          <div key={i} className={albums ? "album" : "placeholder-track"}>
            <div className={albums ? "album-cover placeholder" : "placeholder"} />
            <div className="placeholder-text"><span className="placeholder" /><span className="placeholder" /></div>
          </div>
        ))}
      </div>
    </div>
  );
}
