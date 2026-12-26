import { useEffect, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from "react";
import "./artist.css";
import { smallThumbUrl } from "../shared/thumbs";
import { isAlbumId, type Album } from "../shared/music";
import { ArtistArea, SearchPlaceholder } from "./SearchPlaceholder";
import { usePlayerArtwork } from "./usePlayerArtwork";

declare global {
  interface Window { YT: any; onYouTubeIframeAPIReady?: () => void }
}

type Track = { id: string; title: string; channel: string; thumb: string; views?: string; duration?: string };
type Channel = { id: string; name: string; avatar: string; banner?: string; subs?: number; subsText?: string };
type Artist = { channel: Channel; top: Track[]; albums: Album[] };
// Una sección sin definir todavía está esperando su respuesta.
type SearchState = {
  term: string;
  artist?: Artist | null;
  tracks?: Track[];
  artistError?: boolean;
  tracksError?: boolean;
};
type View = "search" | "liked" | "album" | "artist";

type SuggestArtist = { id: string; name: string; avatar: string; subsText?: string };
type SuggestData = { suggestions: string[]; artist: SuggestArtist | null; track: Track | null };

const EMPTY_SUGGEST: SuggestData = { suggestions: [], artist: null, track: null };

type RecentItem = {
  id: string;
  type: "artist" | "track" | "album";
  title: string;
  subtitle: string;
  thumb: string;
  query?: string;
  track?: Track;
  album?: Album;
};

const normalizeRecent = (item: RecentItem): RecentItem => ({
  ...item,
  thumb: smallThumbUrl(item.thumb),
  track: item.track ? { ...item.track, thumb: smallThumbUrl(item.track.thumb) } : item.track,
  album: item.album ? { ...item.album, thumb: smallThumbUrl(item.album.thumb) } : item.album,
});

const EXPLORE_GENRES = [
  { id: "gen_reg", title: "Reggaetón", color: "#e1118c", query: "reggaeton 2024" },
  { id: "gen_trap", title: "Trap Latino", color: "#ba5d07", query: "trap latino" },
  { id: "gen_hits", title: "Éxitos", color: "#8d67ab", query: "exitos del momento" },
  { id: "gen_pop", title: "Pop en Español", color: "#006450", query: "pop en español" },
  { id: "gen_salsa", title: "Salsa", color: "#dc148c", query: "salsa exitos" },
  { id: "gen_lofi", title: "Lofi", color: "#1e3264", query: "lofi hip hop radio" },
  { id: "gen_rock", title: "Rock Clásico", color: "#e91429", query: "rock clasico" },
  { id: "gen_cumbia", title: "Cumbia", color: "#503750", query: "cumbia peruana" },
];

const RECOMMENDATIONS = [
  {
    id: "rec_reggaeton",
    title: "Reggaetón 2024",
    desc: "Los mayores éxitos de Anuel AA, Bad Bunny, Feid y Rauw Alejandro.",
    query: "reggaeton 2024 exitos",
    thumb: "https://i.ytimg.com/vi/TmKh7lAwnBI/mqdefault.jpg",
  },
  {
    id: "rec_trap",
    title: "Trap Latino",
    desc: "Clásicos y barras de Anuel, Noriel, Arcángel y Bad Bunny.",
    query: "trap latino clasicos",
    thumb: "https://i.ytimg.com/vi/qha3aJQ5ork/mqdefault.jpg",
  },
  {
    id: "rec_hits",
    title: "Éxitos del Momento",
    desc: "Las canciones que lideran las listas en todo el mundo hoy.",
    query: "exitos del momento 2024",
    thumb: "https://i.ytimg.com/vi/1vVHsmUv5zU/mqdefault.jpg",
  },
  {
    id: "rec_salsa",
    title: "Salsa Dura",
    desc: "Lo mejor de la salsa clásica y brava de todos los tiempos.",
    query: "salsa clasica exitos",
    thumb: "https://i.ytimg.com/vi/HbvsF1-MtM8/mqdefault.jpg",
  },
  {
    id: "rec_pop",
    title: "Pop en Español",
    desc: "Canciones pop inolvidables y las baladas más escuchadas.",
    query: "pop en español exitos",
    thumb: "https://i.ytimg.com/vi/OCoARtAdv3A/mqdefault.jpg",
  },
  {
    id: "rec_lofi",
    title: "Lofi para Estudiar",
    desc: "Beats relajantes sin letra para concentrarte y trabajar.",
    query: "lofi hip hop radio beats to relax study to",
    thumb: "https://i.ytimg.com/vi/l98_AtL6paA/mqdefault.jpg",
  },
];

const decode = (s: string) => { const t = document.createElement("textarea"); t.innerHTML = s; return t.value; };
const fmt = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;
const fmtViews = (views?: string) => {
  if (!views) return "";
  const clean = views
    .replace(/\s+(de\s+)?(views?|vistas?|visualizaciones|reproducciones)\s*$/i, "")
    .trim();
  return /^no\b/i.test(clean) ? "" : clean;
};

function parseTrackMeta(rawTitle: string, rawChannel: string) {
  let title = decode(rawTitle)
    .replace(/\s*[\(\[](video oficial|official video|video lírico|video lirico|audio oficial|official audio|audio|letra|lyrics|visualizer|clip oficial|video clip|4k|hd|remix|ft\.[^\)\]]+|feat\.[^\)\]]+)[\)\]]/gi, "")
    .trim();

  let artist = decode(rawChannel).replace(/ - Topic$/i, "").trim();

  if (title.includes(" - ")) {
    const parts = title.split(" - ");
    const potentialArtist = parts[0].trim();
    const potentialTitle = parts.slice(1).join(" - ").trim();
    if (potentialTitle) {
      title = potentialTitle;
      artist = potentialArtist || artist;
    }
  }

  return { title, artist };
}

// Iconos vectoriales estilo Spotify
const SvgPlay = () => <svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor"><path d="M8 5v14l11-7z"/></svg>;
const SvgPause = () => <svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor"><path d="M6 19h4V5H6v14zm8-14v14h4V5h-4z"/></svg>;
const SvgPrev = () => <svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor"><path d="M6 6h2v12H6zm3.5 6l8.5 6V6z"/></svg>;
const SvgNext = () => <svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor"><path d="M6 18l8.5-6L6 6v12zM16 6v12h2V6h-2z"/></svg>;
const SvgShuffle = () => <svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor"><path d="M10.59 9.17L5.41 4 4 5.41l5.17 5.17 1.42-1.41zM14.5 4l2.04 2.04L4 18.59 5.41 20 17.96 7.46 20 9.5V4h-5.5zm.33 9.41l-1.41 1.41 3.13 3.13L14.5 20H20v-5.5l-2.04 2.04-3.13-3.13z"/></svg>;
const SvgRepeat = () => <svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor"><path d="M7 7h10v3l4-4-4-4v3H5v6h2V7zm10 10H7v-3l-4 4 4 4v-3h12v-6h-2v4z"/></svg>;
const SvgHeart = ({ on }: { on: boolean }) => (
  <svg viewBox="0 0 24 24" width="18" height="18" fill={on ? "#1ed760" : "none"} stroke={on ? "#1ed760" : "currentColor"} strokeWidth="2">
    <path d="M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z"/>
  </svg>
);
const SvgVolume = ({ muted }: { muted: boolean }) => (
  <svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor">
    {muted ? (
      <path d="M16.5 12c0-1.77-1.02-3.29-2.5-4.03v2.21l2.45 2.45c.03-.2.05-.41.05-.63zm2.5 0c0 .94-.2 1.82-.54 2.64l1.51 1.51C20.63 14.91 21 13.5 21 12c0-4.28-2.99-7.86-7-8.77v2.06c2.89.86 5 3.54 5 6.71zM4.27 3L3 4.27 7.73 9H3v6h4l5 5v-6.73l4.25 4.25c-.67.52-1.42.93-2.25 1.18v2.06c1.38-.31 2.63-.95 3.69-1.81L19.73 21 21 19.73l-9-9L4.27 3zM12 4L9.91 6.09 12 8.18V4z"/>
    ) : (
      <path d="M3 9v6h4l5 5V4L7 9H3zm13.5 3c0-1.77-1.02-3.29-2.5-4.03v8.05c1.48-.73 2.5-2.25 2.5-4.02zM14 3.23v2.06c2.89.86 5 3.54 5 6.71s-2.11 5.85-5 6.71v2.06c4.01-.91 7-4.49 7-8.77s-2.99-7.86-7-8.77z"/>
    )}
  </svg>
);
const SvgExpand = () => <svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor"><path d="M7 14H5v5h5v-2H7v-3zm-2-4h2V7h3V5H5v5zm12 7h-3v2h5v-5h-2v3zM14 5v2h3v3h2V5h-5z"/></svg>;
const SvgCompress = () => <svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor"><path d="M5 16h3v3h2v-5H5v2zm3-8H5v2h5V5H8v3zm6 11h2v-3h3v-2h-5v5zm2-11V5h-2v5h5V8h-3z"/></svg>;
const SvgDisc = () => <svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor"><circle cx="12" cy="12" r="9" stroke="currentColor" strokeWidth="2" fill="none"/><circle cx="12" cy="12" r="3" fill="currentColor"/></svg>;
const SvgVideo = () => <svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor"><path d="M4 6h16a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2zm6 3v6l5-3-5-3z"/></svg>;
const SvgUser = () => <svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor"><path d="M12 12c2.21 0 4-1.79 4-4s-1.79-4-4-4-4 1.79-4 4 1.79 4 4 4zm0 2c-2.67 0-8 1.34-8 4v2h16v-2c0-2.66-5.33-4-8-4z"/></svg>;
const SvgMic = () => <svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor"><path d="M12 14c1.66 0 3-1.34 3-3V5c0-1.66-1.34-3-3-3S9 3.34 9 5v6c0 1.66 1.34 3 3 3zm5-3c0 2.76-2.24 5-5 5s-5-2.24-5-5H5c0 3.53 2.61 6.43 6 6.92V21h2v-3.08c3.39-.49 6-3.39 6-6.92h-2z"/></svg>;
const SvgMore = () => <svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor"><path d="M6 10c-1.1 0-2 .9-2 2s.9 2 2 2 2-.9 2-2-.9-2-2-2zm12 0c-1.1 0-2 .9-2 2s.9 2 2 2 2-.9 2-2-.9-2-2-2zm-6 0c-1.1 0-2 .9-2 2s.9 2 2 2 2-.9 2-2-.9-2-2-2z"/></svg>;
const SvgHome = () => <svg viewBox="0 0 24 24" width="22" height="22" fill="currentColor"><path d="M10 20v-6h4v6h5v-8h3L12 3 2 12h3v8z"/></svg>;
const SvgSearch = () => <svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor"><path d="M15.5 14h-.79l-.28-.27C15.41 12.59 16 11.11 16 9.5 16 5.91 13.09 3 9.5 3S3 5.91 3 9.5 5.91 16 9.5 16c1.61 0 3.09-.59 4.23-1.57l.27.28v.79l5 4.99L20.49 19l-4.99-5zm-6 0C7.01 14 5 11.99 5 9.5S7.01 5 9.5 5 14 7.01 14 9.5 11.99 14 9.5 14z"/></svg>;
const SvgLibrary = () => <svg viewBox="0 0 24 24" width="22" height="22" fill="currentColor"><path d="M4 6H2v14c0 1.1.9 2 2 2h14v-2H4V6zm16-4H8c-1.1 0-2 .9-2 2v12c0 1.1.9 2 2 2h12c1.1 0 2-.9 2-2V4c0-1.1-.9-2-2-2zm0 14H8V4h12v12z"/></svg>;
const SvgPin = () => <svg viewBox="0 0 24 24" width="12" height="12" fill="currentColor"><path d="M16 9V4h1V2H7v2h1v5c0 1.66-1.34 3-3 3v2h5.97v7l1 1 1-1v-7H19v-2c-1.66 0-3-1.34-3-3z"/></svg>;
const SvgSort = () => <svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor"><path d="M3 18h6v-2H3v2zM3 6v2h18V6H3zm0 7h12v-2H3v2z"/></svg>;
const SvgInstallApp = () => (
  <svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor">
    <path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm0 18c-4.41 0-8-3.59-8-8s3.59-8 8-8 8 3.59 8 8-3.59 8-8 8zm-1-12v5h-2.5l3.5 4 3.5-4H13V8h-2z"/>
  </svg>
);
const SvgBell = () => (
  <svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor">
    <path d="M12 22c1.1 0 2-.9 2-2h-4c0 1.1.9 2 2 2zm6-6v-5c0-3.07-1.63-5.64-4.5-6.32V4c0-.83-.67-1.5-1.5-1.5s-1.5.67-1.5 1.5v.68C7.64 5.36 6 7.92 6 11v5l-2 2v1h16v-1l-2-2zm-2 1H8v-6c0-2.48 1.51-4.5 4-4.5s4 2.02 4 4.5v6z"/>
  </svg>
);
const SvgExternal = () => (
  <svg viewBox="0 0 24 24" width="14" height="14" fill="currentColor">
    <path d="M19 19H5V5h7V3H5c-1.11 0-2 .9-2 2v14c0 1.1.89 2 2 2h14c1.1 0 2-.9 2-2v-7h-2v7zM14 3v2h3.59l-9.83 9.83 1.41 1.41L19 6.41V10h2V3h-7z"/>
  </svg>
);
const SvgPlus = () => (
  <svg viewBox="0 0 24 24" width="22" height="22" fill="currentColor">
    <path d="M19 13h-6v6h-2v-6H5v-2h6V5h2v6h6v2z"/>
  </svg>
);
const SvgDevice = () => (
  <svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor">
    <path d="M4 6h16a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2zm0 2v8h16V8H4zm7 11h2v2h-2z"/>
  </svg>
);
const SvgCheckCircle = () => (
  <svg viewBox="0 0 24 24" width="24" height="24" fill="#1ed760">
    <path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm-2 15l-5-5 1.41-1.41L10 14.17l7.59-7.59L19 8l-9 9z"/>
  </svg>
);
const SvgChevronDown = () => (
  <svg viewBox="0 0 24 24" width="28" height="28" fill="currentColor">
    <path d="M7.41 8.59L12 13.17l4.59-4.58L18 10l-6 6-6-6 1.41-1.41z"/>
  </svg>
);
const SvgPlusCircle = () => (
  <svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" strokeWidth="2">
    <circle cx="12" cy="12" r="10"/>
    <path d="M12 8v8m-4-4h8"/>
  </svg>
);
const SvgShare = () => (
  <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M4 12v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8m-4-6l-4-4-4 4m4-4v13"/>
  </svg>
);
const SvgQueue = () => (
  <svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor">
    <path d="M3 6h18v2H3V6zm0 5h18v2H3v-2zm0 5h12v2H3v-2zm14-1v6l5-3-5-3z"/>
  </svg>
);

const videoSearch = async (term: string, signal?: AbortSignal): Promise<Track[]> => {
  const r = await fetch(`/api/search?q=${encodeURIComponent(term)}`, { signal });
  if (!r.ok) throw new Error("No se pudieron cargar las canciones.");
  const data = await r.json();
  return (data || []).map((i: any) => {
    const meta = parseTrackMeta(i.title, i.channel);
    return { id: i.id, title: meta.title, channel: meta.artist, thumb: smallThumbUrl(i.thumb) };
  });
};

async function findArtist(q: string, signal: AbortSignal): Promise<Artist | null> {
  const r = await fetch(`/api/artist?q=${encodeURIComponent(q)}&v=3`, { signal });
  if (!r.ok) throw new Error("No se pudo cargar el artista.");
  const j = await r.json();
  if (!j || !j.artist) return null;
  return {
    channel: j.artist.channel,
    top: (j.artist.top || []).map((i: any) => {
      const meta = parseTrackMeta(i.title, i.channel);
      return {
        id: i.id,
        title: meta.title,
        channel: meta.artist,
        thumb: smallThumbUrl(i.thumb),
        views: i.views || "",
        duration: i.duration || "",
      };
    }),
    albums: (j.artist.albums || [])
      .filter((a: Album) => isAlbumId(a.id) && a.artist && a.title && a.thumb?.startsWith("http")),
  };
}

async function loadAlbum(a: Album): Promise<Track[]> {
  const params = new URLSearchParams({ id: a.id, artist: a.artist, v: "3" });
  const r = await fetch(`/api/playlist?${params}`);
  if (!r.ok) throw new Error("No se pudo cargar el álbum. Inténtalo de nuevo.");
  return r.json();
}

export default function App() {
  const [view, setView] = useState<View>("search");
  const [q, setQ] = useState("");
  const [searchState, setSearchState] = useState<SearchState | null>(null);
  const artist = searchState?.artist ?? null;
  const results = searchState?.tracks ?? [];
  const artistPending = !!searchState && searchState.artist === undefined;
  const tracksPending = !!searchState && searchState.tracks === undefined;
  const [followingArtist, setFollowingArtist] = useState(false);
  const [album, setAlbum] = useState<{ a: Album; tracks: Track[] } | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [suggestOpen, setSuggestOpen] = useState(false);
  const [suggestIndex, setSuggestIndex] = useState(-1);
  const [suggestData, setSuggestData] = useState<SuggestData>(EMPTY_SUGGEST);
  const [suggestLoading, setSuggestLoading] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [shuffle, setShuffle] = useState(false);
  const [repeat, setRepeat] = useState(false);
  const [homeFilter, setHomeFilter] = useState<"todo" | "musica" | "artistas" | "albumes">("todo");
  const [expandedHomeRow, setExpandedHomeRow] = useState<string | null>(null);
  const [libFilter, setLibFilter] = useState<"todos" | "listas" | "artistas" | "albumes" | "podcasts">("todos");
  const [libSort, setLibSort] = useState<"recents" | "az">("recents");
  const [libExpanded, setLibExpanded] = useState(true);
  const [searchFilter, setSearchFilter] = useState<"todo" | "canciones" | "artistas" | "albumes">("todo");
  const [mobileTab, setMobileTab] = useState<"home" | "search" | "library">("home");
  const [showMenu, setShowMenu] = useState(false);
  const [showNotifs, setShowNotifs] = useState(false);
  const [showProfileModal, setShowProfileModal] = useState(false);
  const [userName, setUserName] = useState(() => localStorage.getItem("yt_username") || "Carlos");
  const [userInitial, setUserInitial] = useState(() => (localStorage.getItem("yt_username") || "Carlos").charAt(0).toUpperCase());
  const menuRef = useRef<HTMLDivElement>(null);
  const notifRef = useRef<HTMLDivElement>(null);
  const [bgTop, setBgTop] = useState("#78290f");
  const [bgBottom, setBgBottom] = useState("#401407");
  const [homeRecs, setHomeRecs] = useState<
    (
      | { kind: "track"; key: string; title: string; subtitle: string; thumb: string; track: Track }
      | { kind: "album"; key: string; title: string; subtitle: string; thumb: string; album: Album }
    )[]
  >([]);
  const [homeRecsLoading, setHomeRecsLoading] = useState(false);
  const [lyrics, setLyrics] = useState<{
    status: "idle" | "loading" | "ok" | "none";
    synced: boolean;
    lines: { time: number; text: string }[];
  }>({ status: "idle", synced: false, lines: [] });
  const lyricsCache = useRef(new Map<string, { synced: boolean; lines: { time: number; text: string }[] }>());
  const lyricsBoxRef = useRef<HTMLDivElement>(null);
  const activeLyricRef = useRef<HTMLButtonElement>(null);
  const [karaokeMode, setKaraokeMode] = useState(false);
  const karaokeBoxRef = useRef<HTMLDivElement>(null);
  const activeKaraokeRef = useRef<HTMLButtonElement>(null);
  const [albumTheme, setAlbumTheme] = useState<{
    top: string;
    mid: string;
    bottom: string;
    glow: string;
  } | null>(null);
  const repeatRef = useRef(repeat);
  repeatRef.current = repeat;
  const shuffleRef = useRef(shuffle);
  shuffleRef.current = shuffle;
  const cache = useRef(new Map<string, SearchState>());
  const activeSearch = useRef<AbortController | null>(null);
  const mainRef = useRef<HTMLElement>(null);
  const albumCache = useRef(new Map<string, Track[]>());
  const albumSeq = useRef(0);
  useEffect(() => () => activeSearch.current?.abort(), []);
  const suggestCache = useRef(new Map<string, SuggestData>());
  const suggestSeq = useRef(0);
  const searchShellRef = useRef<HTMLDivElement>(null);
  const mobileSearchShellRef = useRef<HTMLDivElement>(null);

  const [liked, setLiked] = useState<Track[]>(() => {
    try {
      const stored = JSON.parse(localStorage.getItem("liked") ?? "[]");
      return Array.isArray(stored)
        ? stored.map((t: Track) => ({ ...t, thumb: smallThumbUrl(t.thumb) }))
        : [];
    } catch { return []; }
  });

  const [historyItems, setHistoryItems] = useState<RecentItem[]>(() => {
    try {
      const stored = localStorage.getItem("yt_recents_v2");
      if (!stored) return [];
      const parsed: RecentItem[] = JSON.parse(stored);
      // Eliminar elementos cargados de ejemplo que empezaban con 'rec_'
      return Array.isArray(parsed)
        ? parsed.filter((item) => !item.id.startsWith("rec_")).map(normalizeRecent)
        : [];
    } catch {
      return [];
    }
  });

  // Ocultar las antiguas playlists sin borrar el historial guardado.
  const recents = historyItems.filter(item =>
    item.type !== "album" || (item.album?.artist && isAlbumId(item.album.id))
  );

  const [queue, setQueue] = useState<Track[]>([]);
  const [idx, setIdx] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [ready, setReady] = useState(false);
  const [pos, setPos] = useState(0);
  const [dur, setDur] = useState(0);
  const [vol, setVol] = useState(70);
  const lastVolume = useRef(70);
  const changeVolume = (value: number) => {
    if (value > 0) lastVolume.current = value;
    setVol(value);
  };
  const seeking = useRef(false);
  const player = useRef<any>(null);
  const nextRef = useRef<() => void>(() => {});
  const prevRef = useRef<() => void>(() => {});
  const userPausedRef = useRef(false);
  const silentAudioRef = useRef<HTMLAudioElement | null>(null);
  const retriedRef = useRef<Set<string>>(new Set());
  const recoverTrackRef = useRef<(track: Track) => void>(() => {});
  const lastLoadedIdRef = useRef<string>("");
  const isFetchingAltRef = useRef(false);
  const altQueueRef = useRef<Track[]>([]);

  const current = queue[idx];
  const currentRef = useRef(current);
  currentRef.current = current;
  const isLiked = (id: string) => liked.some((t) => t.id === id);

  const fallbackListenNow: Track[] = [
    {
      id: "ayer_anuel",
      title: "Ayer",
      channel: "DJ Nelson y Anuel AA",
      thumb: "https://i.ytimg.com/vi/OCoARtAdv3A/mqdefault.jpg",
    },
    {
      id: "47_remix",
      title: "47 - Remix",
      channel: "Anuel AA, Ñengo Flow, Sinfonico,...",
      thumb: "https://i.ytimg.com/vi/qha3aJQ5ork/mqdefault.jpg",
    },
  ];

  const listenNowTracks: Track[] = (
    recents.filter((x) => x.type === "track" && x.track).map((x) => x.track!)
  ).slice(0, 4);

  const listenNowList = listenNowTracks.length > 0 ? listenNowTracks : fallbackListenNow;

  const addRecent = (item: RecentItem) => {
    setHistoryItems((prev) => {
      const filtered = prev.filter((x) => x.id !== item.id && x.title.toLowerCase() !== item.title.toLowerCase());
      const updated = [item, ...filtered].slice(0, 24);
      try { localStorage.setItem("yt_recents_v2", JSON.stringify(updated)); } catch {}
      return updated;
    });
  };

  const next = () => {
    if (repeatRef.current) {
      player.current?.seekTo(0, true);
      player.current?.playVideo();
      return;
    }
    if (shuffleRef.current && queue.length > 1) {
      let rand = Math.floor(Math.random() * queue.length);
      if (rand === idx) rand = (idx + 1) % queue.length;
      setIdx(rand);
      return;
    }
    if (idx < queue.length - 1) setIdx(idx + 1);
  };
  const prev = () => { if (pos > 4 || idx === 0) player.current?.seekTo(0, true); else setIdx(idx - 1); };
  nextRef.current = next;
  prevRef.current = prev;

  recoverTrackRef.current = async (track: Track) => {
    if (isFetchingAltRef.current) return;

    // Si ya tenemos candidatos en cola para esta canción, probamos el siguiente
    if (altQueueRef.current.length > 0) {
      const nextAlt = altQueueRef.current.shift()!;
      retriedRef.current.add(nextAlt.id);
      lastLoadedIdRef.current = nextAlt.id;
      const updated = { ...track, id: nextAlt.id };
      currentRef.current = updated;
      setQueue((prevQ) =>
        prevQ.map((item) => (item.id === track.id ? { ...item, id: nextAlt.id } : item))
      );
      player.current?.loadVideoById?.(nextAlt.id);
      player.current?.playVideo?.();
      return;
    }

    isFetchingAltRef.current = true;
    try {
      const cleanTitle = track.title
        .replace(/\(?\s*(official\s*(music\s*)?video|video\s*oficial|official\s*audio|lyric\s*video|visualizer)\s*\)?/gi, "")
        .replace(/[,|•·-]+$/g, "")
        .trim();
      const mainArtist = track.channel.split(/[❌,&]/)[0].trim();
      const query = `${cleanTitle} ${mainArtist} letra audio`.trim();
      const res = await fetch(`/api/search?q=${encodeURIComponent(query)}`);
      const altList: Track[] = res.ok
        ? (await res.json()).map((t: Track) => ({ ...t, thumb: smallThumbUrl(t.thumb) }))
        : [];
      const rawCandidates = Array.isArray(altList)
        ? altList.filter((t) => t.id && t.id !== track.id && !retriedRef.current.has(t.id))
        : [];

      // Priorizar versiones de audio/letra sobre otros videos oficiales
      const candidates = [...rawCandidates].sort((a, b) => {
        const score = (t: Track) => {
          const s = t.title.toLowerCase();
          if (/letra|lyric|audio|topic/.test(s) && !/official\s*video|video\s*oficial/.test(s)) return 0;
          if (/official\s*video|video\s*oficial/.test(s)) return 2;
          return 1;
        };
        return score(a) - score(b);
      }).slice(0, 4);

      if (candidates.length > 0) {
        const firstAlt = candidates.shift()!;
        altQueueRef.current = candidates;
        retriedRef.current.add(firstAlt.id);
        lastLoadedIdRef.current = firstAlt.id;
        const updated = { ...track, id: firstAlt.id };
        currentRef.current = updated;
        setQueue((prevQ) =>
          prevQ.map((item) => (item.id === track.id ? { ...item, id: firstAlt.id } : item))
        );
        isFetchingAltRef.current = false;
        player.current?.loadVideoById?.(firstAlt.id);
        player.current?.playVideo?.();
        return;
      }
    } catch {}
    isFetchingAltRef.current = false;
    altQueueRef.current = [];
    nextRef.current();
  };

  // Audio Keeper en segundo plano (Móvil / PWA)
  useEffect(() => {
    // 1 segundo de silencio WAV en base64 para mantener activo el canal de audio del navegador móvil
    const silentWav = "data:audio/wav;base64,UklGRigAAABXQVZFZm10IBIAAAABAAEARKwAAIhYAQACABAAAABkYXRhAgAAAAEA";
    const audio = new Audio(silentWav);
    audio.loop = true;
    audio.volume = 0.001;
    silentAudioRef.current = audio;

    return () => {
      audio.pause();
      silentAudioRef.current = null;
    };
  }, []);

  // Sincronizar MediaSession API para controles en pantalla de bloqueo y barra de notificaciones
  useEffect(() => {
    if (typeof window === "undefined" || !("mediaSession" in navigator)) return;

    if (current) {
      try {
        navigator.mediaSession.metadata = new MediaMetadata({
          title: current.title,
          artist: current.channel,
          album: "Spotify Web",
          artwork: [
            { src: current.thumb, sizes: "96x96", type: "image/jpeg" },
            { src: current.thumb, sizes: "128x128", type: "image/jpeg" },
            { src: current.thumb, sizes: "192x192", type: "image/jpeg" },
            { src: current.thumb, sizes: "256x256", type: "image/jpeg" },
            { src: current.thumb, sizes: "384x384", type: "image/jpeg" },
            { src: current.thumb, sizes: "512x512", type: "image/jpeg" },
          ],
        });
      } catch {}
    }

    try {
      navigator.mediaSession.playbackState = playing ? "playing" : "paused";
      navigator.mediaSession.setActionHandler("play", () => {
        userPausedRef.current = false;
        silentAudioRef.current?.play().catch(() => {});
        player.current?.playVideo?.();
      });
      navigator.mediaSession.setActionHandler("pause", () => {
        userPausedRef.current = true;
        silentAudioRef.current?.pause();
        player.current?.pauseVideo?.();
      });
      navigator.mediaSession.setActionHandler("previoustrack", () => {
        prevRef.current();
      });
      navigator.mediaSession.setActionHandler("nexttrack", () => {
        nextRef.current();
      });
      navigator.mediaSession.setActionHandler("seekto", (details) => {
        if (details.seekTime != null && player.current?.seekTo) {
          player.current.seekTo(details.seekTime, true);
          setPos(details.seekTime);
        }
      });
    } catch (e) {
      console.warn("MediaSession handler error:", e);
    }
  }, [current?.id, current?.title, current?.channel, current?.thumb, playing]);

  // Listener para mantener la reproducción cuando se cambia de pestaña o se minimiza en móvil
  useEffect(() => {
    const handleVisibility = () => {
      if (document.visibilityState === "visible") {
        if (!userPausedRef.current && player.current?.getPlayerState?.() === 2) {
          player.current?.playVideo?.();
        }
      }
    };
    document.addEventListener("visibilitychange", handleVisibility);
    return () => document.removeEventListener("visibilitychange", handleVisibility);
  }, []);

  // Extracción del color del álbum para crear el degradado de Spotify
  useEffect(() => {
    if (!current?.thumb) return;
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.referrerPolicy = "no-referrer";
    img.onload = () => {
      try {
        const cvs = document.createElement("canvas");
        cvs.width = 16;
        cvs.height = 16;
        const ctx = cvs.getContext("2d");
        if (!ctx) return;
        ctx.drawImage(img, 0, 0, 16, 16);
        const { data } = ctx.getImageData(0, 0, 16, 16);
        let r = 0, g = 0, b = 0, count = 0;
        for (let i = 0; i < data.length; i += 4) {
          const pr = data[i], pg = data[i + 1], pb = data[i + 2];
          const max = Math.max(pr, pg, pb);
          const min = Math.min(pr, pg, pb);
          const sat = max === 0 ? 0 : (max - min) / max;
          const weight = 1 + sat * 2;
          r += pr * weight;
          g += pg * weight;
          b += pb * weight;
          count += weight;
        }
        r = Math.round(r / count);
        g = Math.round(g / count);
        b = Math.round(b / count);

        const topR = Math.min(185, Math.max(50, r));
        const topG = Math.min(185, Math.max(25, g));
        const topB = Math.min(185, Math.max(20, b));

        const btmR = Math.round(topR * 0.42);
        const btmG = Math.round(topG * 0.42);
        const btmB = Math.round(topB * 0.42);

        setBgTop(`rgb(${topR}, ${topG}, ${topB})`);
        setBgBottom(`rgb(${btmR}, ${btmG}, ${btmB})`);
      } catch {
        setBgTop("#78290f");
        setBgBottom("#401407");
      }
    };
    img.onerror = () => {
      setBgTop("#78290f");
      setBgBottom("#401407");
    };
    img.src = current.thumb;
    return () => {
      img.onload = null;
      img.onerror = null;
    };
  }, [current?.id, current?.thumb]);

  // Extracción del color dominante de la portada del álbum para su cabecera
  useEffect(() => {
    const thumb = album?.a.thumb;
    if (!thumb) {
      setAlbumTheme(null);
      return;
    }
    setAlbumTheme(null);
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.referrerPolicy = "no-referrer";
    img.onload = () => {
      try {
        const size = 24;
        const cvs = document.createElement("canvas");
        cvs.width = size;
        cvs.height = size;
        const ctx = cvs.getContext("2d");
        if (!ctx) return;
        ctx.drawImage(img, 0, 0, size, size);
        const { data } = ctx.getImageData(0, 0, size, size);

        let rSum = 0, gSum = 0, bSum = 0, wSum = 0;
        let allR = 0, allG = 0, allB = 0, allW = 0;

        for (let i = 0; i < data.length; i += 4) {
          const pr = data[i], pg = data[i + 1], pb = data[i + 2], pa = data[i + 3];
          if (pa < 128) continue;
          const max = Math.max(pr, pg, pb);
          const min = Math.min(pr, pg, pb);
          const lum = (max + min) / 2;
          const sat = max === 0 ? 0 : (max - min) / max;

          const baseW = 1 + sat * 2;
          allR += pr * baseW;
          allG += pg * baseW;
          allB += pb * baseW;
          allW += baseW;

          // Ignorar negros muy oscuros y blancos muy quemados para captar el color real
          if (lum < 25 || lum > 225) continue;
          const w = (0.4 + sat * 3) * (1 - Math.abs(lum - 115) / 140);
          if (w <= 0) continue;
          rSum += pr * w;
          gSum += pg * w;
          bSum += pb * w;
          wSum += w;
        }

        const r = wSum > 0 ? Math.round(rSum / wSum) : Math.round(allR / (allW || 1));
        const g = wSum > 0 ? Math.round(gSum / wSum) : Math.round(allG / (allW || 1));
        const b = wSum > 0 ? Math.round(bSum / wSum) : Math.round(allB / (allW || 1));

        // Limitar brillo máximo para mantener buen contraste con el texto blanco
        const maxC = Math.max(r, g, b, 1);
        const scale = maxC > 145 ? 145 / maxC : maxC < 55 ? 55 / maxC : 1;
        const topR = Math.round(r * scale);
        const topG = Math.round(g * scale);
        const topB = Math.round(b * scale);

        const glowScale = Math.min(1.35, 195 / Math.max(topR, topG, topB, 1));
        const glowR = Math.min(255, Math.round(topR * glowScale));
        const glowG = Math.min(255, Math.round(topG * glowScale));
        const glowB = Math.min(255, Math.round(topB * glowScale));

        setAlbumTheme({
          top: `rgb(${topR}, ${topG}, ${topB})`,
          mid: `rgb(${Math.round(topR * 0.62)}, ${Math.round(topG * 0.62)}, ${Math.round(topB * 0.62)})`,
          bottom: `rgb(${Math.round(topR * 0.24)}, ${Math.round(topG * 0.24)}, ${Math.round(topB * 0.24)})`,
          glow: `rgba(${glowR}, ${glowG}, ${glowB}, 0.5)`,
        });
      } catch {
        setAlbumTheme(null);
      }
    };
    img.onerror = () => setAlbumTheme(null);
    img.src = thumb;
    return () => {
      img.onload = null;
      img.onerror = null;
    };
  }, [album?.a.id, album?.a.thumb]);

  useEffect(() => {
    const init = () => {
      player.current = new window.YT.Player("yt", {
        width: "100%",
        height: "100%",
        playerVars: {
          playsinline: 1,
          controls: 0,
          rel: 0,
          modestbranding: 1,
          enablejsapi: 1,
          autoplay: 1,
          origin: typeof window !== "undefined" ? window.location.origin : undefined,
        },
        events: {
          onReady: () => {
            setReady(true);
            if (currentRef.current && lastLoadedIdRef.current !== currentRef.current.id) {
              lastLoadedIdRef.current = currentRef.current.id;
              player.current.loadVideoById(currentRef.current.id);
            }
          },
          onStateChange: (e: any) => {
            const isPlay = e.data === 1;
            setPlaying(isPlay);
            if (isPlay) {
              userPausedRef.current = false;
              isFetchingAltRef.current = false;
              altQueueRef.current = [];
              setError("");
              silentAudioRef.current?.play().catch(() => {});
            }
            if (e.data === 0) nextRef.current();

            // Si el navegador móvil pausó automáticamente el audio al cambiar de app o bloquear pantalla:
            if (e.data === 2 && document.visibilityState === "hidden" && !userPausedRef.current) {
              setTimeout(() => {
                if (!userPausedRef.current && player.current?.playVideo) {
                  player.current.playVideo();
                }
              }, 300);
            }
          },
          onError: (e: any) => {
            console.warn("YouTube Player error:", e.data);
            const cur = currentRef.current;
            if (!cur || isFetchingAltRef.current) return;
            if (!retriedRef.current.has(cur.id) || altQueueRef.current.length > 0) {
              retriedRef.current.add(cur.id);
              recoverTrackRef.current(cur);
            } else {
              altQueueRef.current = [];
              setError(`YouTube restringió este video (código ${e.data}). Pasando al siguiente.`);
              nextRef.current();
            }
          },
        },
      });
    };
    if (window.YT?.Player) init();
    else {
      window.onYouTubeIframeAPIReady = init;
      const s = document.createElement("script");
      s.src = "https://www.youtube.com/iframe_api";
      document.head.appendChild(s);
    }
    return () => player.current?.destroy?.();
  }, []);

  useEffect(() => {
    if (ready && current && lastLoadedIdRef.current !== current.id) {
      lastLoadedIdRef.current = current.id;
      player.current.loadVideoById(current.id);
    }
  }, [current?.id, ready]);
  useEffect(() => { if (ready) player.current.setVolume(vol); }, [vol, ready]);
  useEffect(() => {
    if (!ready) return;
    const t = setInterval(() => {
      if (seeking.current) return;
      setPos(player.current.getCurrentTime?.() ?? 0);
      setDur(player.current.getDuration?.() ?? 0);
    }, 200);
    return () => clearInterval(t);
  }, [ready]);
  useEffect(() => { localStorage.setItem("liked", JSON.stringify(liked)); }, [liked]);

  useEffect(() => {
    // Limpiar caché antiguo de búsquedas de la API previa y quitar ejemplos iniciales
    try {
      Object.keys(localStorage).forEach((k) => {
        if (k.startsWith("yt_cache_")) localStorage.removeItem(k);
      });
      const stored = localStorage.getItem("yt_recents_v2");
      if (stored) {
        const parsed: RecentItem[] = JSON.parse(stored);
        if (Array.isArray(parsed)) {
          const cleaned = parsed.filter((item) => !item.id.startsWith("rec_")).map(normalizeRecent);
          if (JSON.stringify(cleaned) !== JSON.stringify(parsed)) {
            localStorage.setItem("yt_recents_v2", JSON.stringify(cleaned));
            setHistoryItems(cleaned);
          }
        }
      }
    } catch {}
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setExpanded(false);
        setShowMenu(false);
        setShowNotifs(false);
        setShowProfileModal(false);
        setSuggestOpen(false);
      }
    };
    const onClickOutside = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setShowMenu(false);
      }
      if (notifRef.current && !notifRef.current.contains(e.target as Node)) {
        setShowNotifs(false);
      }
      if (searchShellRef.current && !searchShellRef.current.contains(e.target as Node)) {
        setSuggestOpen(false);
      }
      if (
        mobileSearchShellRef.current &&
        !mobileSearchShellRef.current.contains(e.target as Node)
      ) {
        setSuggestOpen(false);
      }
    };
    window.addEventListener("keydown", onKey);
    document.addEventListener("mousedown", onClickOutside);
    return () => {
      window.removeEventListener("keydown", onKey);
      document.removeEventListener("mousedown", onClickOutside);
    };
  }, []);

  // Reinicia el estado de "Seguir" cuando se abre otro artista
  useEffect(() => {
    setFollowingArtist(false);
  }, [artist?.channel.id]);

  // Autocompletado del buscador (sugerencias + artista/canción) con debounce
  useEffect(() => {
    const term = q.trim();
    if (!suggestOpen || term.length < 2) {
      setSuggestData(EMPTY_SUGGEST);
      setSuggestLoading(false);
      setSuggestIndex(-1);
      return;
    }

    const key = term.toLowerCase();
    const cached = suggestCache.current.get(key);
    if (cached) {
      setSuggestData(cached);
      setSuggestLoading(false);
      return;
    }

    const controller = new AbortController();
    setSuggestData(EMPTY_SUGGEST);
    setSuggestLoading(true);
    const timer = window.setTimeout(async () => {
      const seq = ++suggestSeq.current;
      try {
        const res = await fetch(`/api/suggest?q=${encodeURIComponent(term)}`, { signal: controller.signal });
        if (!res.ok) throw new Error("suggest");
        const json: any = await res.json();
        if (controller.signal.aborted || seq !== suggestSeq.current) return;

        const artist: SuggestArtist | null =
          json?.artist && json.artist.name
            ? {
                id: String(json.artist.id || ""),
                name: String(json.artist.name),
                avatar: String(json.artist.avatar || ""),
                subsText: json.artist.subsText ? String(json.artist.subsText) : undefined,
              }
            : null;

        const track: Track | null =
          json?.track && json.track.id
            ? (() => {
                const meta = parseTrackMeta(
                  String(json.track.title || ""),
                  String(json.track.channel || "")
                );
                return {
                  id: String(json.track.id),
                  title: meta.title,
                  channel: meta.artist,
                  thumb: String(json.track.thumb || ""),
                };
              })()
            : null;

        const data: SuggestData = {
          suggestions: Array.isArray(json?.suggestions)
            ? json.suggestions
                .filter((s: unknown): s is string => typeof s === "string" && s.trim().length > 0)
                .slice(0, 6)
            : [],
          artist,
          track,
        };

        if (suggestCache.current.size > 40) suggestCache.current.clear();
        suggestCache.current.set(key, data);
        setSuggestData(data);
        setSuggestIndex(-1);
      } catch {
        if (!controller.signal.aborted) setSuggestData(EMPTY_SUGGEST);
      } finally {
        if (!controller.signal.aborted) setSuggestLoading(false);
      }
    }, 220);

    return () => {
      controller.abort();
      window.clearTimeout(timer);
    };
  }, [q, suggestOpen]);

  const resetSearch = () => {
    activeSearch.current?.abort();
    albumSeq.current++;
    setLoading(false);
    setSearchState(null);
    setQ("");
    setSuggestOpen(false);
    setSuggestIndex(-1);
    setView("search");
    setError("");
    setAlbum(null);
    mainRef.current?.scrollTo({ top: 0 });
  };

  const search = async (term: string, destination: "search" | "artist" = "search") => {
    term = term.trim();
    if (!term) return resetSearch();
    activeSearch.current?.abort();
    albumSeq.current++;
    setLoading(false);
    setQ(term);
    setError("");
    setSearchFilter("todo");
    setSuggestOpen(false);
    mainRef.current?.scrollTo({ top: 0 });

    const key = term.toLowerCase();
    const hit = cache.current.get(key);
    setView(hit && !hit.artist ? "search" : destination);
    setSearchState(hit ?? { term });
    if (hit) return;

    const controller = new AbortController();
    activeSearch.current = controller;
    const signal = typeof AbortSignal.any === "function"
      ? AbortSignal.any([controller.signal, AbortSignal.timeout(15000)])
      : controller.signal;
    const update = (patch: Partial<SearchState>) => {
      if (controller.signal.aborted) return;
      setSearchState(prev => prev && { ...prev, ...patch });
    };

    // Cada sección se actualiza en cuanto llega, incluso si falla la otra.
    const profile = findArtist(term, signal).then(a => {
      if (controller.signal.aborted) return;
      update({ artist: a });
      if (a) {
        addRecent({
          id: "art_" + a.channel.name.toLowerCase(),
          type: "artist",
          title: a.channel.name,
          subtitle: "Artista",
          thumb: a.channel.avatar,
          query: a.channel.name,
        });
      }
      return a;
    }).catch(() => {
      update({ artist: null, artistError: true });
      return undefined;
    });

    const songs = videoSearch(term, signal).then(tracks => {
      update({ tracks });
      return tracks;
    }).catch(() => {
      update({ tracks: [], tracksError: true });
      return undefined;
    });

    const [a, tracks] = await Promise.all([profile, songs]);
    if (controller.signal.aborted) return;
    if (a !== undefined && tracks && (!a || a.albums.length)) {
      cache.current.set(key, { term, artist: a, tracks });
    }
  };

  const openAlbum = async (a: Album) => {
    const seq = ++albumSeq.current;
    setError("");

    const key = JSON.stringify([a.id, a.artist]);
    setLoading(true);
    try {
      const tracks = albumCache.current.get(key) ?? await loadAlbum(a);
      if (seq !== albumSeq.current) return;
      if (tracks.length) albumCache.current.set(key, tracks);
      setAlbum({ a, tracks });
      setView("album");

      addRecent({
        id: "alb_" + a.id,
        type: "album",
        title: a.title,
        subtitle: `Álbum • ${a.artist}`,
        thumb: a.thumb,
        album: a,
      });
    }
    catch (e) { if (seq === albumSeq.current) setError((e as Error).message); }
    finally { if (seq === albumSeq.current) setLoading(false); }
  };

  const play = (list: Track[], i = 0) => {
    if (list.length) {
      const t = list[i];
      setQueue(list);
      setIdx(i);
      userPausedRef.current = false;
      silentAudioRef.current?.play().catch(() => {});

      // En PC / Desktop NO expandir a pantalla completa automáticamente:
      // la música suena directamente en la barra inferior de Spotify mientras se navega.
      // En móvil (<= 768px) sí se abre a pantalla completa.
      if (typeof window !== "undefined" && window.innerWidth <= 768) {
        setExpanded(true);
      } else {
        setExpanded(false);
      }

      // Iniciar reproducción sincrónica en el evento de click (política de autoplay)
      currentRef.current = t;
      retriedRef.current.delete(t.id);
      altQueueRef.current = [];
      isFetchingAltRef.current = false;
      setError("");
      if (player.current?.loadVideoById) {
        lastLoadedIdRef.current = t.id;
        player.current.loadVideoById(t.id);
        player.current.playVideo?.();
      }

      // Guardar en recientes la canción reproducida
      addRecent({
        id: "track_" + t.id,
        type: "track",
        title: t.title,
        subtitle: `Canción • ${t.channel}`,
        thumb: t.thumb,
        track: t,
      });
    }
  };

  const handleRecentClick = (item: RecentItem) => {
    if (item.type === "artist") {
      // Abrir directamente el perfil para artistas guardados en la biblioteca
      search(item.query || item.title, "artist");
    } else if (item.type === "track") {
      // Reproducir la canción inmediatamente
      if (item.track) {
        play([item.track], 0);
      } else {
        const seq = ++albumSeq.current;
        setLoading(true);
        videoSearch(item.query || item.title).then((tracks) => {
          if (seq !== albumSeq.current) return;
          if (tracks.length > 0) {
            play(tracks, 0);
          } else {
            search(item.query || item.title);
          }
        }).catch(() => {
          if (seq === albumSeq.current) setError("No se pudo cargar la canción.");
        }).finally(() => { if (seq === albumSeq.current) setLoading(false); });
      }
    } else if (item.type === "album") {
      if (item.album) {
        openAlbum(item.album);
      } else {
        search(item.query || item.title);
      }
    } else {
      search(item.query || item.title);
    }
  };

  const toggle = () => {
    if (playing) {
      userPausedRef.current = true;
      silentAudioRef.current?.pause();
      player.current?.pauseVideo();
    } else {
      userPausedRef.current = false;
      silentAudioRef.current?.play().catch(() => {});
      player.current?.playVideo();
    }
  };
  const toggleLike = (t: Track) =>
    setLiked((l) => (l.some((x) => x.id === t.id) ? l.filter((x) => x.id !== t.id) : [t, ...l]));

  const renderTracks = (list: Track[]) => (
    <ul className="tracks">
      {list.map((t, i) => (
        <li key={t.id + i} className={current?.id === t.id ? "active" : ""}>
          <button className="row" onClick={() => play(list, i)}>
            <img src={t.thumb} alt="" referrerPolicy="no-referrer" loading="lazy" decoding="async" />
            <span className="meta"><b>{t.title}</b><small>{t.channel}</small></span>
          </button>
          <button className={"heart" + (isLiked(t.id) ? " on" : "")} onClick={() => toggleLike(t)}
            aria-label={isLiked(t.id) ? "Quitar de me gusta" : "Guardar en me gusta"}>
            <SvgHeart on={isLiked(t.id)} />
          </button>
        </li>
      ))}
    </ul>
  );

  const subs = artist?.channel.subs;
  const artistHeroImg = artist?.channel.banner || "";
  const featuredTrack = current || artist?.top[0];
  const artwork = usePlayerArtwork(featuredTrack, expanded || view === "artist");
  const artworkStyle = {
    "--art-ratio": artwork.ratio,
    aspectRatio: String(artwork.ratio),
    maxWidth: artwork.width,
  } as React.CSSProperties;
  const empty = !searchState;
  const showArtist = searchFilter === "todo" || searchFilter === "artistas";
  const showAlbums = searchFilter === "todo" || searchFilter === "albumes";
  const showSongs = searchFilter === "todo" || searchFilter === "canciones";
  const searchBusy = (artistPending && (showArtist || showAlbums)) || (tracksPending && showSongs);
  const searchFailed = (searchState?.artistError && (showArtist || showAlbums)) || (searchState?.tracksError && showSongs);
  const showSearch = view === "search" || (view === "artist" && !artist && !artistPending);
  const progressPct = dur > 0 ? Math.min(100, Math.max(0, (pos / dur) * 100)) : 0;
  const expandLabel = expanded ? "Minimizar reproductor" : "Ampliar reproductor";

  // Filtrado de las 8 tarjetas rápidas
  const hour = new Date().getHours();
  const greeting = hour < 12 ? "Buenos días" : hour < 20 ? "Buenas tardes" : "Buenas noches";
  const filteredRecents = recents.filter((item) => {
    if (homeFilter === "artistas") return item.type === "artist";
    if (homeFilter === "albumes") return item.type === "album";
    if (homeFilter === "musica") return item.type === "track";
    return true;
  }).slice(0, 8);

  // Buscar letra sincronizada (LRCLIB - sin tokens ni API key)
  useEffect(() => {
    if (!current?.id || !current?.title) {
      setLyrics({ status: "idle", synced: false, lines: [] });
      return;
    }

    const cached = lyricsCache.current.get(current.id);
    if (cached) {
      setLyrics({ status: cached.lines.length ? "ok" : "none", synced: cached.synced, lines: cached.lines });
      return;
    }

    const parseLrc = (raw: string) => {
      const out: { time: number; text: string }[] = [];
      for (const line of raw.split(/\r?\n/)) {
        const matches = [...line.matchAll(/\[(\d{1,2}):(\d{2})(?:\.(\d{1,3}))?\]/g)];
        const text = line.replace(/\[[^\]]*\]/g, "").trim();
        if (!matches.length || !text) continue;
        for (const m of matches) {
          const mins = Number(m[1]);
          const secs = Number(m[2]);
          const frac = m[3] ? Number("0." + m[3]) : 0;
          out.push({ time: mins * 60 + secs + frac, text });
        }
      }
      return out.sort((a, b) => a.time - b.time);
    };

    const cleanTitle = decode(current.title)
      .replace(/[\(\[][^\)\]]*(video|oficial|official|audio|lyric|letra|visualizer|clip|4k|hd)[^\)\]]*[\)\]]/gi, "")
      .replace(/\s*[-|•]\s*(video|oficial|official|audio|lyric|letra|visualizer).*$/gi, "")
      .replace(/[,|•·]+$/g, "")
      .trim();
    const cleanArtist = decode(current.channel || "")
      .split(/[❌,&]/)[0]
      .replace(/\s*-\s*topic$/i, "")
      .replace(/\s+(ft\.?|feat\.?).*$/i, "")
      .trim();

    const controller = new AbortController();
    setLyrics({ status: "loading", synced: false, lines: [] });

    const run = async () => {
      try {
        const queries = [
          `${cleanTitle} ${cleanArtist}`.trim(),
          cleanTitle,
        ].filter((q, i, arr) => q && arr.indexOf(q) === i);

        let best: any = null;
        for (const q of queries) {
          const r = await fetch(`https://lrclib.net/api/search?q=${encodeURIComponent(q)}`, {
            signal: controller.signal,
          });
          if (!r.ok) continue;
          const list = await r.json();
          if (!Array.isArray(list) || !list.length) continue;

          const tLow = cleanTitle.toLowerCase();
          const aLow = cleanArtist.toLowerCase();
          const scored = list
            .filter((item: any) => item?.syncedLyrics || item?.plainLyrics)
            .map((item: any) => {
              let s = item.syncedLyrics ? 10 : 0;
              const itTitle = String(item.trackName || "").toLowerCase();
              const itArtist = String(item.artistName || "").toLowerCase();
              if (itTitle === tLow) s += 6;
              else if (tLow && (itTitle.includes(tLow) || tLow.includes(itTitle))) s += 3;
              if (aLow && (itArtist.includes(aLow) || aLow.includes(itArtist))) s += 4;
              return { item, s };
            })
            .sort((x, y) => y.s - x.s);

          if (scored[0]) {
            best = scored[0].item;
            if (best.syncedLyrics) break;
          }
        }

        if (controller.signal.aborted) return;

        if (best?.syncedLyrics) {
          const lines = parseLrc(best.syncedLyrics);
          if (lines.length) {
            lyricsCache.current.set(current.id, { synced: true, lines });
            setLyrics({ status: "ok", synced: true, lines });
            return;
          }
        }
        if (best?.plainLyrics) {
          const lines = String(best.plainLyrics)
            .split(/\r?\n/)
            .map((t) => t.trim())
            .filter(Boolean)
            .map((text) => ({ time: -1, text }));
          if (lines.length) {
            lyricsCache.current.set(current.id, { synced: false, lines });
            setLyrics({ status: "ok", synced: false, lines });
            return;
          }
        }
        lyricsCache.current.set(current.id, { synced: false, lines: [] });
        setLyrics({ status: "none", synced: false, lines: [] });
      } catch (e: any) {
        if (e?.name === "AbortError") return;
        setLyrics({ status: "none", synced: false, lines: [] });
      }
    };

    run();
    return () => controller.abort();
  }, [current?.id, current?.title, current?.channel]);

  const activeLyricIdx = (() => {
    if (!lyrics.synced || !lyrics.lines.length) return -1;
    let found = -1;
    for (let i = 0; i < lyrics.lines.length; i++) {
      if (lyrics.lines[i].time <= pos + 0.15) found = i;
      else break;
    }
    return found;
  })();

  // Auto-scroll suave de la línea activa dentro del panel de letra
  useEffect(() => {
    if (activeLyricIdx < 0) return;
    const box = lyricsBoxRef.current;
    const el = activeLyricRef.current;
    if (!box || !el) return;
    const boxRect = box.getBoundingClientRect();
    const elRect = el.getBoundingClientRect();
    const target = elRect.top - boxRect.top + box.scrollTop - box.clientHeight / 2 + elRect.height / 2;
    box.scrollTo({ top: Math.max(0, target), behavior: "smooth" });
  }, [activeLyricIdx]);

  // Al cerrar la pantalla completa, volver a la portada por defecto para la próxima apertura
  useEffect(() => {
    if (!expanded) setKaraokeMode(false);
  }, [expanded]);

  // Auto-scroll suave en modo Karaoke a pantalla completa
  useEffect(() => {
    if (!karaokeMode || !expanded || activeLyricIdx < 0) return;
    const box = karaokeBoxRef.current;
    const el = activeKaraokeRef.current;
    if (!box || !el) return;
    const boxRect = box.getBoundingClientRect();
    const elRect = el.getBoundingClientRect();
    const target = elRect.top - boxRect.top + box.scrollTop - box.clientHeight * 0.42 + elRect.height / 2;
    box.scrollTo({ top: Math.max(0, target), behavior: "smooth" });
  }, [activeLyricIdx, karaokeMode, expanded]);

  // Accesos rápidos: recientes + recomendaciones para completar la cuadrícula
  const quickShortcuts: {
    key: string;
    title: string;
    subtitle: string;
    thumb: string;
    artist?: boolean;
    hint: string;
    onClick: () => void;
  }[] = [];

  const seenQuick = new Set<string>();
  for (const item of filteredRecents) {
    const dedupeKey = `${item.type}:${item.title.toLowerCase().replace(/\s+/g, " ").trim()}`;
    const thumbKey = item.thumb ? `thumb:${item.thumb}` : "";
    if (seenQuick.has(dedupeKey) || (thumbKey && seenQuick.has(thumbKey))) continue;
    seenQuick.add(dedupeKey);
    if (thumbKey) seenQuick.add(thumbKey);
    const subtitle =
      item.type === "artist"
        ? "Artista"
        : item.type === "album"
          ? "Álbum"
          : "Canción";
    quickShortcuts.push({
      key: item.id,
      title: item.title,
      subtitle,
      thumb: item.thumb,
      artist: item.type === "artist",
      hint: item.type === "artist" ? `Ir al perfil de ${item.title}` : `Reproducir ${item.title}`,
      onClick: () => handleRecentClick(item),
    });
    if (quickShortcuts.length >= 8) break;
  }

  if (homeFilter === "todo") {
    for (const r of RECOMMENDATIONS) {
      if (quickShortcuts.length >= 8) break;
      quickShortcuts.push({
        key: r.id,
        title: r.title,
        subtitle: "Mix",
        thumb: r.thumb,
        hint: `Escuchar ${r.title}`,
        onClick: () => search(r.query),
      });
    }
  }

  // Filtrado de la biblioteca lateral
  const sidebarItems = recents
    .filter((item) => {
      if (libFilter === "artistas") return item.type === "artist";
      if (libFilter === "listas") return item.type === "album" || item.type === "track";
      if (libFilter === "albumes") return item.type === "album";
      if (libFilter === "podcasts") return false;
      return true;
    })
    .slice()
    .sort((a, b) => (libSort === "az" ? a.title.localeCompare(b.title, "es") : 0));

  // Filtrar canales no musicales / automáticos para artistas y emisoras
  const isCleanArtistName = (name: string) =>
    Boolean(name) &&
    !/\s*-\s*(tema|topic)\s*$/i.test(name) &&
    !/(free\s*fire|garena|gameplay|gaming|esports|playthrough|noticias|news|podcast)/i.test(name);

  // Filas del inicio
  const favoriteArtists = recents
    .filter((item) => item.type === "artist" && isCleanArtistName(item.title))
    .slice(0, 12);

  // Artistas semilla basados en lo que realmente escucha el usuario
  const seedArtists = (() => {
    const names: string[] = [];
    const seen = new Set<string>();
    const add = (raw?: string) => {
      if (!raw) return;
      const clean = raw
        .split(/[❌,&]/)[0]
        .replace(/\s*-\s*Topic$/i, "")
        .replace(/\s+ft\.?.*$/i, "")
        .trim();
      const k = clean.toLowerCase();
      if (!clean || clean.length < 2 || seen.has(k)) return;
      seen.add(k);
      names.push(clean);
    };
    for (const r of recents) {
      if (r.type === "artist") add(r.title);
      else if (r.type === "album") add(r.album?.artist || r.subtitle);
      else if (r.type === "track") add(r.track?.channel || r.subtitle);
      if (names.length >= 3) break;
    }
    if (names.length < 3) {
      for (const t of liked) {
        add(t.channel);
        if (names.length >= 3) break;
      }
    }
    return names;
  })();
  const seedKey = seedArtists.join("|");

  // Cargar recomendaciones reales (canciones y álbumes) según los artistas escuchados
  useEffect(() => {
    if (!seedKey) {
      setHomeRecs([]);
      setHomeRecsLoading(false);
      return;
    }
    let cancelled = false;
    const cacheKey = "yt_home_recs_v1";
    try {
      const raw = localStorage.getItem(cacheKey);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (
          parsed?.seedKey === seedKey &&
          Array.isArray(parsed?.items) &&
          Date.now() - (parsed.ts || 0) < 6 * 60 * 60 * 1000
        ) {
          setHomeRecs(parsed.items);
          setHomeRecsLoading(false);
          return;
        }
      }
    } catch {}

    const controller = new AbortController();
    setHomeRecsLoading(true);
    const artistsToFetch = seedKey.split("|").filter(Boolean);
    const recentTrackIds = new Set(recents.filter((r) => r.track).map((r) => r.track!.id));
    const recentAlbumIds = new Set(recents.filter((r) => r.album).map((r) => r.album!.id));

    Promise.allSettled(artistsToFetch.map((name) => findArtist(name, controller.signal))).then((results) => {
      if (cancelled) return;
      const trackItems: { kind: "track"; key: string; title: string; subtitle: string; thumb: string; track: Track }[] = [];
      const albumItems: { kind: "album"; key: string; title: string; subtitle: string; thumb: string; album: Album }[] = [];
      const seenKeys = new Set<string>();
      const seenThumbs = new Set<string>();

      for (const res of results) {
        if (res.status !== "fulfilled" || !res.value) continue;
        const a = res.value;
        for (const alb of a.albums || []) {
          if (!alb.id || !alb.thumb || recentAlbumIds.has(alb.id)) continue;
          const k = `alb:${alb.id}`;
          const tk = `title:${alb.title.toLowerCase().trim()}`;
          if (seenKeys.has(k) || seenKeys.has(tk) || seenThumbs.has(alb.thumb)) continue;
          seenKeys.add(k);
          seenKeys.add(tk);
          seenThumbs.add(alb.thumb);
          albumItems.push({
            kind: "album",
            key: k,
            title: alb.title,
            subtitle: alb.year ? `Álbum • ${alb.artist || a.channel.name} • ${alb.year}` : `Álbum • ${alb.artist || a.channel.name}`,
            thumb: alb.thumb,
            album: alb,
          });
        }
        for (const tr of a.top || []) {
          if (!tr.id || !tr.thumb || recentTrackIds.has(tr.id)) continue;
          const k = `trk:${tr.id}`;
          const tk = `title:${tr.title.toLowerCase().trim()}`;
          if (seenKeys.has(k) || seenKeys.has(tk) || seenThumbs.has(tr.thumb)) continue;
          seenKeys.add(k);
          seenKeys.add(tk);
          seenThumbs.add(tr.thumb);
          trackItems.push({
            kind: "track",
            key: k,
            title: tr.title,
            subtitle: `Canción • ${tr.channel || a.channel.name}`,
            thumb: tr.thumb,
            track: tr,
          });
        }
      }

      // Alternar álbumes y canciones para una fila variada
      const merged: typeof homeRecs = [];
      const maxLen = Math.max(albumItems.length, trackItems.length);
      for (let i = 0; i < maxLen && merged.length < 12; i++) {
        if (i < albumItems.length) merged.push(albumItems[i]);
        if (i < trackItems.length && merged.length < 12) merged.push(trackItems[i]);
      }

      setHomeRecs(merged);
      setHomeRecsLoading(false);
      try {
        localStorage.setItem(cacheKey, JSON.stringify({ seedKey, ts: Date.now(), items: merged }));
      } catch {}
    });

    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [seedKey]);
  const radioStations = favoriteArtists.map((a) => ({
    id: "radio_" + a.id,
    title: a.title.replace(/\s*-\s*(tema|topic)\s*$/i, "").trim(),
    thumb: a.thumb,
    query: `${a.title.replace(/\s*-\s*(tema|topic)\s*$/i, "").trim()} mejores canciones exitos`,
  }));

  const playStation = async (station: { title: string; query: string }) => {
    setError("");
    setLoading(true);
    try {
      const tracks = await videoSearch(station.query);
      if (tracks.length > 0) {
        play(tracks, 0);
      } else {
        search(station.query);
      }
    } catch {
      search(station.query);
    } finally {
      setLoading(false);
    }
  };

  const highlightSuggestion = (text: string) => {
    const term = q.trim();
    const at = term ? text.toLowerCase().indexOf(term.toLowerCase()) : -1;
    if (at < 0) return text;
    return (
      <>
        {text.slice(0, at)}
        <b>{text.slice(at, at + term.length)}</b>
        {text.slice(at + term.length)}
      </>
    );
  };

  const editSearch = (text: string) => {
    if (!text) return resetSearch();
    setQ(text);
    setSuggestOpen(true);
    setSuggestIndex(-1);
  };

  const onSearchKeyDown = (e: ReactKeyboardEvent<HTMLInputElement>) => {
    const count = suggestData.suggestions.length;
    if (e.key === "ArrowDown" && count > 0) {
      e.preventDefault();
      setSuggestOpen(true);
      setSuggestIndex((i) => (i + 1) % count);
    } else if (e.key === "ArrowUp" && count > 0) {
      e.preventDefault();
      setSuggestOpen(true);
      setSuggestIndex((i) => (i <= 0 ? count - 1 : i - 1));
    } else if (e.key === "Enter" && suggestIndex >= 0 && suggestIndex < count) {
      e.preventDefault();
      search(suggestData.suggestions[suggestIndex]);
    } else if (e.key === "Escape") {
      setSuggestOpen(false);
    }
  };

  const suggestionsDropdown = (
    <div className="search-suggest" onMouseDown={(e) => e.preventDefault()}>
      {suggestData.suggestions.map((text, i) => (
        <button
          key={text}
          type="button"
          className={"suggest-row" + (suggestIndex === i ? " active" : "")}
          onClick={() => search(text)}
          onMouseEnter={() => setSuggestIndex(i)}
        >
          <SvgSearch />
          <span className="suggest-text">{highlightSuggestion(text)}</span>
          <span className="suggest-enter" aria-hidden="true">↗</span>
        </button>
      ))}

      {suggestData.artist && (
        <>
          <div className="suggest-divider" />
          <button
            type="button"
            className="suggest-entity"
            onClick={() => search(suggestData.artist!.name)}
          >
            {suggestData.artist.avatar && (
              <img
                src={suggestData.artist.avatar}
                alt=""
                className="artist"
                referrerPolicy="no-referrer"
                decoding="async"
              />
            )}
            <span className="suggest-entity-info">
              <b>{suggestData.artist.name}</b>
              <small>
                {suggestData.artist.subsText === "Artista oficial" ? "Artista oficial" : "Artista"}
              </small>
            </span>
            <span className="suggest-pill">Ver artista</span>
          </button>
        </>
      )}

      {suggestData.track && (
        <>
          {!suggestData.artist && <div className="suggest-divider" />}
          <div className="suggest-entity suggest-track">
            <button
              type="button"
              className="suggest-track-main"
              onClick={() => {
                setSuggestOpen(false);
                play([suggestData.track!], 0);
              }}
            >
              {suggestData.track.thumb && (
                <img src={suggestData.track.thumb} alt="" referrerPolicy="no-referrer" loading="lazy" decoding="async" />
              )}
              <span className="suggest-entity-info">
                <b>{suggestData.track.title}</b>
                <small>
                  <span className="explicit-badge">E</span> Canción · {suggestData.track.channel}
                </small>
              </span>
            </button>
            <button
              type="button"
              className={"suggest-add" + (isLiked(suggestData.track.id) ? " liked" : "")}
              onClick={(e) => {
                e.stopPropagation();
                toggleLike(suggestData.track!);
              }}
              aria-label={isLiked(suggestData.track.id) ? "Quitar de me gusta" : "Guardar en me gusta"}
            >
              {isLiked(suggestData.track.id) ? <SvgCheckCircle /> : <SvgPlusCircle />}
            </button>
          </div>
        </>
      )}

      {suggestLoading &&
        suggestData.suggestions.length === 0 &&
        !suggestData.artist &&
        !suggestData.track && (
          <div className="suggest-loading">
            <span className="suggest-spinner" /> Buscando…
          </div>
        )}

      {!suggestLoading &&
        !suggestData.artist &&
        !suggestData.track &&
        suggestData.suggestions.length === 0 && (
          <div className="suggest-empty">Sin sugerencias para «{q.trim()}»</div>
        )}

      <div className="suggest-footer">
        <span>Enter para buscar</span>
        <span>Esc para cerrar</span>
      </div>
    </div>
  );

  return (
    <div className={"app" + (libExpanded ? "" : " side-compact")}>
      {/* Barra lateral Tu biblioteca estilo Spotify */}
      <aside className={"side" + (libExpanded ? "" : " compact")}>
        <div className="lib-header">
          <button className="lib-title-btn" onClick={resetSearch}>
            <SvgLibrary />
            <span>Tu biblioteca</span>
          </button>
          <div className="lib-header-actions">
            <button className="lib-create-btn" title="Crear" onClick={() => setView("search")}>
              <span className="lib-create-plus">+</span> Crear
            </button>
            <button
              className="lib-expand-btn"
              title={libExpanded ? "Contraer biblioteca" : "Expandir biblioteca"}
              onClick={() => setLibExpanded((v) => !v)}
            >
              {libExpanded ? <SvgCompress /> : <SvgExpand />}
            </button>
          </div>
        </div>

        <div className="lib-pills">
          {([
            ["listas", "Listas"],
            ["artistas", "Artistas"],
            ["albumes", "Álbumes"],
            ["podcasts", "Pódcasts"],
          ] as const).map(([key, label]) => (
            <button
              key={key}
              className={"filter-pill" + (libFilter === key ? " active" : "")}
              onClick={() => setLibFilter((f) => (f === key ? "todos" : key))}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="lib-tools">
          <button className="lib-search-btn" title="Buscar" onClick={() => setView("search")}>
            <SvgSearch />
          </button>
          <button
            className="lib-sort-btn"
            title={libSort === "recents" ? "Ordenar A-Z" : "Ordenar por recientes"}
            onClick={() => setLibSort((s) => (s === "recents" ? "az" : "recents"))}
          >
            <span>{libSort === "recents" ? "Recientes" : "A-Z"}</span>
            <SvgSort />
          </button>
        </div>

        <div className="lib-list">
          {/* Tarjeta Canciones que te gustan */}
          <div
            className={"lib-item" + (view === "liked" ? " active" : "")}
            onClick={() => setView("liked")}
          >
            <div className="lib-item-icon liked">
              <SvgHeart on={true} />
            </div>
            <div className="lib-item-info">
              <b>Canciones que te gustan</b>
              <small>
                <span className="lib-pin"><SvgPin /></span> Lista • {liked.length} {liked.length === 1 ? "canción" : "canciones"}
              </small>
            </div>
          </div>

          {/* Lista de escuchados recientemente en la barra lateral */}
          {sidebarItems.map((item) => (
            <div
              key={item.id}
              className="lib-item"
              onClick={() => handleRecentClick(item)}
              title={item.type === "artist" ? `Ver perfil de ${item.title}` : `Reproducir ${item.title}`}
            >
              <img
                src={item.thumb}
                alt=""
                className={item.type === "artist" ? "artist" : ""}
                referrerPolicy="no-referrer"
                loading="lazy"
                decoding="async"
              />
              <div className="lib-item-info">
                <b>{item.title}</b>
                <small>{item.subtitle}</small>
              </div>
            </div>
          ))}
        </div>
      </aside>

      <main
        className={
          "main" +
          (view === "artist" && artist ? " artist-view-active" : "") +
          (view === "album" && album ? " album-view-active" : "")
        }
        ref={mainRef}
      >
        {/* Header para móviles */}
        <div className="mobile-header">
          {mobileTab === "home" && (
            <div className="mobile-top-bar">
              <button
                className="user-avatar-btn mobile-avatar"
                onClick={() => setShowProfileModal(true)}
                title={`Cuenta de ${userName}`}
                aria-label="Cuenta"
              >
                <span className="user-avatar-circle">{userInitial}</span>
              </button>

              <div className="mobile-filter-pills">
                <button
                  className={"filter-pill" + (homeFilter === "todo" ? " active" : "")}
                  onClick={() => setHomeFilter("todo")}
                >
                  Todo
                </button>
                <button
                  className={"filter-pill" + (homeFilter === "musica" ? " active" : "")}
                  onClick={() => setHomeFilter("musica")}
                >
                  Música
                </button>
                <button
                  className={"filter-pill" + (homeFilter === "artistas" ? " active" : "")}
                  onClick={() => setHomeFilter("artistas")}
                >
                  Artistas
                </button>
                <button
                  className={"filter-pill" + (homeFilter === "albumes" ? " active" : "")}
                  onClick={() => setHomeFilter("albumes")}
                >
                  Álbumes
                </button>
              </div>
            </div>
          )}

          {mobileTab === "search" && (
            <div className="mobile-search-bar-wrap">
              <div className="mobile-search-top-row">
                <button
                  className="user-avatar-btn mobile-avatar"
                  onClick={() => setShowProfileModal(true)}
                  title={`Cuenta de ${userName}`}
                  aria-label="Cuenta"
                >
                  <span className="user-avatar-circle">{userInitial}</span>
                </button>
                <h1 className="mobile-search-title">Buscar</h1>
              </div>

              <div className="mobile-search-shell" ref={mobileSearchShellRef}>
                <form className="mobile-search-box" onSubmit={(e) => { e.preventDefault(); search(q); }}>
                  <SvgSearch />
                  <input
                    value={q}
                    onChange={(e) => editSearch(e.target.value)}
                    onFocus={() => setSuggestOpen(true)}
                    onKeyDown={onSearchKeyDown}
                    placeholder="¿Qué quieres escuchar?"
                    aria-label="Buscar"
                    autoCapitalize="none"
                    autoCorrect="off"
                    autoComplete="off"
                  />
                  {q && (
                    <button
                      type="button"
                      className="mobile-clear-btn"
                      onClick={resetSearch}
                      aria-label="Borrar búsqueda"
                    >
                      ✕
                    </button>
                  )}
                </form>
                {suggestOpen && q.trim().length >= 2 && suggestionsDropdown}
              </div>
            </div>
          )}

          {mobileTab === "library" && (
            <div className="mobile-lib-header">
              <button
                className="user-avatar-btn mobile-avatar"
                onClick={() => setShowProfileModal(true)}
                title={`Cuenta de ${userName}`}
                aria-label="Cuenta"
              >
                <span className="user-avatar-circle">{userInitial}</span>
              </button>
              <h2>Tu biblioteca</h2>
              <button className="lib-add-btn" onClick={() => setMobileTab("search")}>+</button>
            </div>
          )}
        </div>

        {/* Barra superior Desktop con botón de inicio, buscador y acceso a cuenta */}
        <div className="top-nav desktop-only">
          <div className="top-nav-left">
            <button
              className="home-btn"
              onClick={resetSearch}
              title="Inicio"
            >
              <SvgHome />
            </button>

            <div className="search-shell" ref={searchShellRef}>
              <form className="searchbar-box" onSubmit={(e) => { e.preventDefault(); search(q); }}>
                <SvgSearch />
                <input
                  value={q}
                  onChange={(e) => editSearch(e.target.value)}
                  onFocus={() => setSuggestOpen(true)}
                  onKeyDown={onSearchKeyDown}
                  placeholder="¿Qué quieres reproducir?"
                  aria-label="Buscar"
                  autoComplete="off"
                />
              </form>
              {suggestOpen && q.trim().length >= 2 && suggestionsDropdown}
            </div>
          </div>

          <div className="top-nav-right">
            <button
              className="install-app-btn"
              onClick={() => alert("¡Spotify Web está instalado y listo para usar en tu navegador!")}
              title="Instalar app"
            >
              <SvgInstallApp />
              <span>Instalar app</span>
            </button>

            <div className="notif-wrapper" ref={notifRef}>
              <button
                className="notif-btn"
                onClick={() => { setShowNotifs(!showNotifs); setShowMenu(false); }}
                title="Novedades"
                aria-label="Novedades"
              >
                <SvgBell />
                <span className="notif-badge" />
              </button>

              {showNotifs && (
                <div className="spotify-dropdown notif-dropdown">
                  <div className="dropdown-header">Novedades</div>
                  <div className="notif-item">
                    <b>Anuel AA & Trap Latino</b>
                    <small>Catálogo y álbumes cargados en alta calidad.</small>
                  </div>
                  <div className="notif-item">
                    <b>Búsquedas ilimitadas</b>
                    <small>Acceso directo sin límites de cuota de YouTube.</small>
                  </div>
                </div>
              )}
            </div>

            <div className="user-menu-wrapper" ref={menuRef}>
              <button
                className="user-avatar-btn"
                onClick={() => { setShowMenu(!showMenu); setShowNotifs(false); }}
                title={`Cuenta de ${userName}`}
                aria-label="Menú de cuenta"
              >
                <span className="user-avatar-circle">{userInitial}</span>
              </button>

              {showMenu && (
                <div className="spotify-dropdown user-dropdown">
                  <button
                    className="dropdown-item"
                    onClick={() => { setShowProfileModal(true); setShowMenu(false); }}
                  >
                    <span>Cuenta</span>
                    <SvgExternal />
                  </button>
                  <button
                    className="dropdown-item"
                    onClick={() => { setShowProfileModal(true); setShowMenu(false); }}
                  >
                    <span>Perfil</span>
                  </button>
                  <button
                    className="dropdown-item"
                    onClick={() => {
                      alert("Ya cuentas con Plan Ilimitado sin interrupciones.");
                      setShowMenu(false);
                    }}
                  >
                    <span>Mejorar tu cuenta</span>
                    <SvgExternal />
                  </button>
                  <button
                    className="dropdown-item"
                    onClick={() => { setShowProfileModal(true); setShowMenu(false); }}
                  >
                    <span>Configuración</span>
                  </button>
                  <div className="dropdown-divider" />
                  <button
                    className="dropdown-item"
                    onClick={() => {
                      if (confirm("¿Cerrar sesión y reiniciar historial?")) {
                        localStorage.removeItem("yt_recents_v2");
                        window.location.reload();
                      }
                    }}
                  >
                    <span>Cerrar sesión</span>
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>

        {error && <p className="msg err">{error}</p>}
        {loading && <p className="msg">Cargando…</p>}

        {/* Vista Móvil: Tu biblioteca */}
        {mobileTab === "library" && view === "search" && (
          <section className="mobile-library-section">
            <div className="lib-pills" style={{ margin: "4px 0 16px" }}>
              {([
                ["listas", "Listas"],
                ["artistas", "Artistas"],
                ["albumes", "Álbumes"],
                ["podcasts", "Pódcasts"],
              ] as const).map(([key, label]) => (
                <button
                  key={key}
                  className={"filter-pill" + (libFilter === key ? " active" : "")}
                  onClick={() => setLibFilter((f) => (f === key ? "todos" : key))}
                >
                  {label}
                </button>
              ))}
            </div>
            <div className="lib-list">
              <div className="lib-item" onClick={() => setView("liked")}>
                <div className="lib-item-icon liked"><SvgHeart on={true} /></div>
                <div className="lib-item-info">
                  <b>Canciones que te gustan</b>
                  <small>
                    <span className="lib-pin"><SvgPin /></span> Lista • {liked.length} {liked.length === 1 ? "canción" : "canciones"}
                  </small>
                </div>
              </div>
              {sidebarItems.map((item) => (
                <div key={item.id} className="lib-item" onClick={() => handleRecentClick(item)}>
                  <img src={item.thumb} alt="" className={item.type === "artist" ? "artist" : ""} referrerPolicy="no-referrer" loading="lazy" decoding="async" />
                  <div className="lib-item-info">
                    <b>{item.title}</b>
                    <small>{item.subtitle}</small>
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}

        {/* Vista Móvil: Explorar géneros en pestaña Buscar cuando no hay búsqueda activa */}
        {mobileTab === "search" && empty && (
          <section className="mobile-explore-section">
            <div className="section-head">
              <h2>Explorar todo</h2>
            </div>
            <div className="explore-grid">
              {EXPLORE_GENRES.map((g) => (
                <div
                  key={g.id}
                  className="genre-tile"
                  style={{ backgroundColor: g.color }}
                  onClick={() => search(g.query)}
                >
                  <span>{g.title}</span>
                </div>
              ))}
            </div>
          </section>
        )}

        {showSearch && (mobileTab === "home" || !empty) && (
          <>
            {empty && (
              <section>
                {/* Cabecera del inicio: saludo + filtros integrados */}
                <div className="home-top-row">
                  <h1 className="home-greeting">{greeting}</h1>

                  <div className="home-pills">
                    {([
                      ["todo", "Todo"],
                      ["musica", "Música"],
                      ["artistas", "Artistas"],
                      ["albumes", "Álbumes"],
                    ] as const).map(([key, label]) => (
                      <button
                        key={key}
                        className={"filter-pill" + (homeFilter === key ? " active" : "")}
                        onClick={() => setHomeFilter(key)}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Cuadrícula de accesos rápidos rediseñada */}
                {quickShortcuts.length > 0 && (
                  <div className="quick-grid">
                    {quickShortcuts.map((item) => (
                      <div
                        key={item.key}
                        className="quick-card"
                        onClick={item.onClick}
                        title={item.hint}
                      >
                        <div className={"quick-card-media" + (item.artist ? " artist" : "")}>
                          <img
                            src={item.thumb}
                            alt=""
                            className={"quick-card-img" + (item.artist ? " artist" : "")}
                            referrerPolicy="no-referrer"
                            loading="lazy"
                            decoding="async"
                          />
                        </div>
                        <div className="quick-card-copy">
                          <span className="quick-card-title">{item.title}</span>
                          <span className="quick-card-sub">{item.subtitle}</span>
                        </div>
                        <button
                          className="quick-card-play"
                          onClick={(e) => { e.stopPropagation(); item.onClick(); }}
                          aria-label="Reproducir"
                        >
                          <SvgPlay />
                        </button>
                      </div>
                    ))}
                  </div>
                )}

                {recents.length > 0 && filteredRecents.length === 0 && (
                  <p className="msg">No hay elementos en esta categoría todavía.</p>
                )}

                {/* Recomendada para hoy (basada en tu actividad real) */}
                <section className="home-section">
                  <div className="section-head">
                    <div className="section-title-block">
                      <small className="section-sub">
                        {seedArtists.length > 0
                          ? `Basada en ${seedArtists.slice(0, 2).join(" y ")}`
                          : "Inspirada en tu actividad reciente"}
                      </small>
                      <h2>Recomendada para hoy</h2>
                    </div>
                    {homeRecs.length > 6 && (
                      <button
                        className="show-all"
                        onClick={() => setExpandedHomeRow((v) => (v === "recommended" ? null : "recommended"))}
                      >
                        {expandedHomeRow === "recommended" ? "Mostrar menos" : "Mostrar todos"}
                      </button>
                    )}
                  </div>
                  {homeRecs.length > 0 ? (
                    <div className={"home-row" + (expandedHomeRow === "recommended" ? " wrap" : "")}>
                      {homeRecs.map((item) => {
                        const recTracks = homeRecs
                          .filter((x): x is Extract<typeof item, { kind: "track" }> => x.kind === "track")
                          .map((x) => x.track);
                        const onSelect = () => {
                          if (item.kind === "album") {
                            openAlbum(item.album);
                          } else {
                            const i = recTracks.findIndex((t) => t.id === item.track.id);
                            play(recTracks, i >= 0 ? i : 0);
                          }
                        };
                        return (
                          <button
                            key={item.key}
                            className="home-card"
                            onClick={onSelect}
                            title={item.kind === "album" ? `Abrir álbum ${item.title}` : `Reproducir ${item.title}`}
                          >
                            <div className="home-card-cover">
                              <img src={item.thumb} alt={item.title} referrerPolicy="no-referrer" decoding="async" />
                              <span className="home-card-play"><SvgPlay /></span>
                            </div>
                            <b>{item.title}</b>
                            <small>{item.subtitle}</small>
                          </button>
                        );
                      })}
                    </div>
                  ) : homeRecsLoading ? (
                    <p className="msg">Buscando canciones y álbumes según lo que escuchas…</p>
                  ) : (
                    <p className="msg">Escucha o busca algunos artistas y aquí aparecerán canciones y álbumes recomendados para ti.</p>
                  )}
                </section>

                {/* Tus artistas favoritos */}
                {favoriteArtists.length > 0 && (
                  <section className="home-section">
                    <div className="section-head">
                      <h2>Tus artistas favoritos</h2>
                      <button
                        className="show-all"
                        onClick={() => setExpandedHomeRow((v) => (v === "artists" ? null : "artists"))}
                      >
                        {expandedHomeRow === "artists" ? "Mostrar menos" : "Mostrar todos"}
                      </button>
                    </div>
                    <div className={"home-row" + (expandedHomeRow === "artists" ? " wrap" : "")}>
                      {favoriteArtists.map((a) => (
                        <button
                          key={a.id}
                          className="home-card home-card-artist"
                          onClick={() => handleRecentClick(a)}
                          title={`Ver perfil de ${a.title}`}
                        >
                          <div className="home-card-cover circle">
                            <img src={a.thumb} alt={a.title} referrerPolicy="no-referrer" loading="lazy" decoding="async" />
                          </div>
                          <b>{a.title}</b>
                          <small>Artista</small>
                        </button>
                      ))}
                    </div>
                  </section>
                )}

                {/* Emisoras recomendadas */}
                {radioStations.length > 0 && (
                  <section className="home-section">
                    <div className="section-head">
                      <div className="section-title-block">
                        <small className="section-sub">Música sin fin basada en tus canciones y artistas favoritos.</small>
                        <h2>Emisoras recomendadas</h2>
                      </div>
                      <button
                        className="show-all"
                        onClick={() => setExpandedHomeRow((v) => (v === "stations" ? null : "stations"))}
                      >
                        {expandedHomeRow === "stations" ? "Mostrar menos" : "Mostrar todos"}
                      </button>
                    </div>
                    <div className={"home-row" + (expandedHomeRow === "stations" ? " wrap" : "")}>
                      {radioStations.map((s) => (
                        <button
                          key={s.id}
                          className="home-card"
                          onClick={() => playStation(s)}
                          title={`Reproducir Radio ${s.title}`}
                        >
                          <div className="home-card-cover">
                            <img src={s.thumb} alt="" referrerPolicy="no-referrer" loading="lazy" decoding="async" />
                            <span className="home-card-badge">RADIO</span>
                            <span className="home-card-play"><SvgPlay /></span>
                          </div>
                          <b>Radio {s.title}</b>
                          <small>Mix continuo • {s.title}</small>
                        </button>
                      ))}
                    </div>
                  </section>
                )}
              </section>
            )}

            {!empty && (
              <div className="search-results">
                <div className="search-filters">
                  {([
                    ["todo", "Todo"],
                    ["canciones", "Canciones"],
                    ["artistas", "Artistas"],
                    ["albumes", "Álbumes"],
                  ] as const).map(([key, label]) => (
                    <button
                      key={key}
                      className={"filter-pill" + (searchFilter === key ? " active" : "")}
                      onClick={() => setSearchFilter(key)}
                    >
                      {label}
                    </button>
                  ))}
                </div>

                <div className="search-status" role="status">
                  {searchBusy ? `Buscando ${searchState.term}` : `Resultados de ${searchState.term}`}
                </div>
                <div key={searchState.term} aria-busy={searchBusy}>
                  <ArtistArea key={searchFilter} pending={artistPending}>
                    {artistPending && showArtist && <SearchPlaceholder kind="artist" />}

                    {artist && showArtist && (
                      <div
                        className="artist-result result-enter"
                        role="button"
                        tabIndex={0}
                        onClick={() => {
                          setView("artist");
                          mainRef.current?.scrollTo({ top: 0 });
                        }}
                        onKeyDown={(e) => {
                          if (e.key === "Enter" || e.key === " ") {
                            e.preventDefault();
                            setView("artist");
                            mainRef.current?.scrollTo({ top: 0 });
                          }
                        }}
                        title={`Ver perfil de ${artist.channel.name}`}
                      >
                        {artist.channel.avatar && (
                          <img
                            className="artist-result-avatar"
                            src={artist.channel.avatar}
                            alt={artist.channel.name}
                            referrerPolicy="no-referrer"
                            loading="lazy"
                            decoding="async"
                          />
                        )}
                        <div className="artist-result-info">
                          <b>{artist.channel.name}</b>
                          <small>Artista</small>
                        </div>
                        <div className="artist-result-actions">
                          <button
                            className={"artist-follow" + (followingArtist ? " on" : "")}
                            onClick={(e) => {
                              e.stopPropagation();
                              setFollowingArtist((v) => !v);
                            }}
                          >
                            {followingArtist ? "Siguiendo" : "Seguir"}
                          </button>
                          <button
                            className="artist-result-play"
                            aria-label={`Reproducir ${artist.channel.name}`}
                            onClick={(e) => {
                              e.stopPropagation();
                              play(artist.top);
                            }}
                          >
                            <SvgPlay />
                          </button>
                        </div>
                      </div>
                    )}

                    {artistPending && showAlbums && <SearchPlaceholder kind="albums" />}
                    {artist && artist.albums.length > 0 && showAlbums && (
                      <section className="search-discography result-enter">
                        <h2>Discografía</h2>
                        <div className="albums">
                          {artist.albums.map((a) => (
                            <button key={a.id} className="album" onClick={() => openAlbum(a)}>
                              <div className="album-cover">
                                <img src={a.thumb} alt="" referrerPolicy="no-referrer" loading="lazy" decoding="async" />
                                <span className="album-cover-play"><SvgPlay /></span>
                              </div>
                              <b title={a.title}>{a.title}</b>
                              <small>{a.year ? `${a.year} • Álbum` : "Álbum"}</small>
                            </button>
                          ))}
                        </div>
                      </section>
                    )}
                  </ArtistArea>
                  {tracksPending && showSongs && <SearchPlaceholder kind="tracks" />}
                  {results.length > 0 && showSongs && (
                    <section className="result-enter">
                      <h2>Canciones</h2>
                      {renderTracks(results)}
                    </section>
                  )}

                  {searchState.artistError && (showArtist || showAlbums) && (
                    <p className="msg err">No se pudo cargar el artista y su discografía.</p>
                  )}
                  {searchState.tracksError && showSongs && <p className="msg err">No se pudieron cargar las canciones.</p>}
                  {!searchBusy && !searchFailed && (
                    <>
                      {searchFilter === "todo" && !artist && !results.length && (
                        <p className="msg result-enter">No se encontraron resultados para «{searchState.term}».</p>
                      )}
                      {searchFilter === "artistas" && !artist && <p className="msg">No se encontraron artistas.</p>}
                      {searchFilter === "albumes" && !artist?.albums.length && <p className="msg">No se encontraron álbumes.</p>}
                      {searchFilter === "canciones" && !results.length && <p className="msg">No se encontraron canciones.</p>}
                    </>
                  )}
                </div>
              </div>
            )}

          </>
        )}

        {view === "artist" && artistPending && <SearchPlaceholder kind="profile" />}
        {view === "artist" && artist && (
          <div className="artist-layout result-enter" key={artist.channel.id}>
            <div className="artist-content">
              <button className="back artist-back-btn" onClick={() => setView("search")} aria-label="Volver">
                <span className="artist-back-label">‹ Volver</span>
                <span className="artist-back-ico" aria-hidden="true">‹</span>
              </button>
              <section className="artist-hero">
                    {artistHeroImg && (
                      <img
                        className="artist-hero-img"
                        src={artistHeroImg}
                        alt=""
                        referrerPolicy="no-referrer"
                        decoding="async"
                      />
                    )}
                    <div className="artist-hero-shade" />
                    {!artist.channel.banner && artist.channel.avatar && (
                      <img
                        className="artist-hero-avatar"
                        src={artist.channel.avatar}
                        alt={artist.channel.name}
                        referrerPolicy="no-referrer"
                        decoding="async"
                      />
                    )}
                    <div className="artist-hero-text">
                      {artist.channel.subsText === "Artista oficial" ? (
                        <span className="artist-verified">
                          <SvgCheckCircle /> Artista oficial
                        </span>
                      ) : (
                        <span className="artist-verified muted">Canal de YouTube</span>
                      )}
                      <h1>{artist.channel.name}</h1>
                      <p>
                        {artist.channel.subsText
                          ? artist.channel.subsText === "Artista oficial"
                            ? "Artista oficial en YouTube"
                            : `${artist.channel.subsText} suscriptores en YouTube`
                          : subs
                            ? `${new Intl.NumberFormat("es", { notation: "compact" }).format(subs)} suscriptores en YouTube`
                            : "Artista"}
                      </p>
                    </div>
                  </section>

                  <div className="artist-actions">
                    <button
                      className="artist-play"
                      onClick={() => play(artist.top)}
                      aria-label="Reproducir populares"
                      title="Reproducir"
                    >
                      <SvgPlay />
                    </button>
                    <button
                      className="artist-action"
                      onClick={() => play([...artist.top].sort(() => Math.random() - 0.5))}
                      aria-label="Reproducir aleatoriamente"
                      title="Aleatorio"
                    >
                      <SvgShuffle />
                    </button>
                    <button
                      className={"artist-follow" + (followingArtist ? " on" : "")}
                      onClick={() => setFollowingArtist((v) => !v)}
                    >
                      {followingArtist ? "Siguiendo" : "Seguir"}
                    </button>
                    <button className="artist-action artist-more" aria-label="Más opciones" title="Más opciones">
                      <SvgMore />
                    </button>
                  </div>

                  {artist.top.length > 0 && (
                    <section className="artist-popular">
                      <h2>Populares</h2>
                      <ul className="popular-list">
                        {artist.top.map((t, i) => (
                          <li key={t.id + i} className={current?.id === t.id ? "active" : ""}>
                            <button
                              className="popular-index"
                              onClick={() => play(artist.top, i)}
                              aria-label={`Reproducir ${t.title}`}
                            >
                              <span className="popular-num">{i + 1}</span>
                              <span className="popular-play-ico"><SvgPlay /></span>
                            </button>
                            <button className="popular-main" onClick={() => play(artist.top, i)}>
                              <img src={t.thumb} alt="" referrerPolicy="no-referrer" loading="lazy" decoding="async" />
                              <span className="popular-meta">
                                <b title={t.title}>{t.title}</b>
                                <small>{t.channel}</small>
                              </span>
                            </button>
                            <span className="popular-views">{fmtViews(t.views) || "—"}</span>
                            <span className="popular-duration">{t.duration || "—"}</span>
                            <button
                              className={"heart" + (isLiked(t.id) ? " on" : "")}
                              onClick={() => toggleLike(t)}
                              aria-label={isLiked(t.id) ? "Quitar de me gusta" : "Guardar en me gusta"}
                            >
                              <SvgHeart on={isLiked(t.id)} />
                            </button>
                          </li>
                        ))}
                      </ul>
                    </section>
                  )}

                  {artist.albums.length > 0 && (
                    <section>
                      <h2>Discografía</h2>
                      <div className="albums">
                        {artist.albums.map((a) => (
                          <button key={a.id} className="album" onClick={() => openAlbum(a)}>
                            <div className="album-cover">
                              <img src={a.thumb} alt="" referrerPolicy="no-referrer" loading="lazy" decoding="async" />
                              <span className="album-cover-play"><SvgPlay /></span>
                            </div>
                            <b title={a.title}>{a.title}</b>
                            <small>{a.year ? `${a.year} • Álbum` : "Álbum"}</small>
                          </button>
                        ))}
                      </div>
                    </section>
                  )}

                  {results.length > 0 && (
                    <section>
                      <h2>Más canciones</h2>
                      {renderTracks(results)}
                    </section>
                  )}
                </div>

                {featuredTrack && (
                  <aside className="artist-rail">
                    <div className="rail-card">
                      <div className="rail-header">
                        {current ? "En reproducción" : "Destacado del artista"}
                      </div>
                      <button
                        className="rail-art-btn"
                        onClick={() => play([featuredTrack], 0)}
                        aria-label={`Reproducir ${featuredTrack.title}`}
                      >
                        <img src={artwork.src} style={artworkStyle} alt="" referrerPolicy="no-referrer" loading="lazy" decoding="async" />
                        <span className="rail-art-play"><SvgPlay /></span>
                      </button>
                      <div className="rail-title-row">
                        <div>
                          <b title={featuredTrack.title}>{featuredTrack.title}</b>
                          <small>{featuredTrack.channel}</small>
                        </div>
                        <button
                          className={"rail-add" + (isLiked(featuredTrack.id) ? " on" : "")}
                          onClick={() => toggleLike(featuredTrack)}
                          aria-label={isLiked(featuredTrack.id) ? "Quitar de me gusta" : "Guardar en me gusta"}
                        >
                          {isLiked(featuredTrack.id) ? <SvgCheckCircle /> : <SvgPlus />}
                        </button>
                      </div>
                      <button
                        className="rail-video-btn"
                        onClick={() => alert("Modo video activado.")}
                      >
                        <SvgVideo /> Cambiar a video
                      </button>
                    </div>

                    <div
                      className="rail-lyrics-card"
                      style={{ background: `linear-gradient(155deg, ${bgTop}, ${bgBottom})` }}
                    >
                      <div className="rail-lyrics-head">
                        <b>{lyrics.synced ? "Letra sincronizada" : "Letra"}</b>
                        {lyrics.synced && <span className="rail-lyrics-live" title="Sincronizada con la canción" />}
                      </div>

                      {!current ? (
                        <p className="idle">Reproduce una canción para ver su letra.</p>
                      ) : lyrics.status === "loading" ? (
                        <p className="idle">Buscando letra…</p>
                      ) : lyrics.status === "ok" ? (
                        <div className="rail-lyrics-scroll" ref={lyricsBoxRef}>
                          {lyrics.lines.map((line, i) => {
                            const isActive = lyrics.synced && i === activeLyricIdx;
                            const isPast = lyrics.synced && activeLyricIdx >= 0 && i < activeLyricIdx;
                            return (
                              <button
                                key={`${i}-${line.time}`}
                                ref={isActive ? activeLyricRef : undefined}
                                type="button"
                                className={
                                  "rail-lyric-line" +
                                  (isActive ? " active" : "") +
                                  (isPast ? " past" : "") +
                                  (lyrics.synced ? " clickable" : "")
                                }
                                onClick={() => {
                                  if (lyrics.synced && line.time >= 0 && player.current?.seekTo) {
                                    player.current.seekTo(line.time, true);
                                    setPos(line.time);
                                  }
                                }}
                                disabled={!lyrics.synced}
                              >
                                {line.text}
                              </button>
                            );
                          })}
                        </div>
                      ) : (
                        <p className="idle">Letra no disponible para esta canción.</p>
                      )}
                    </div>
                  </aside>
                )}
              </div>
            )}

        {view === "album" && album && (
          <section className="album-section">
            <button className="back artist-back-btn album-back-btn" onClick={() => setView("search")} aria-label="Volver">
              <span className="artist-back-label">‹ Volver</span>
              <span className="artist-back-ico" aria-hidden="true">‹</span>
            </button>
            <div
              className="albumhead"
              style={
                albumTheme
                  ? ({
                      "--album-top": albumTheme.top,
                      "--album-mid": albumTheme.mid,
                      "--album-bottom": albumTheme.bottom,
                      "--album-glow": albumTheme.glow,
                    } as React.CSSProperties)
                  : undefined
              }
            >
              <img src={album.a.thumb} alt="" referrerPolicy="no-referrer" decoding="async" />
              <div>
                <h2>{album.a.title}</h2>
                <p>{album.a.artist} · {album.tracks.length} canciones</p>
                <button className="big" onClick={() => play(album.tracks)} aria-label="Reproducir álbum">▶</button>
              </div>
            </div>
            {album.tracks.length ? renderTracks(album.tracks) : <p className="msg">Este álbum no tiene canciones disponibles.</p>}
          </section>
        )}

        {view === "liked" && (
          <section>
            <h2>Canciones que me gustan</h2>
            {liked.length ? renderTracks(liked) : <p className="msg">Aún no tienes canciones guardadas. Toca el corazón en cualquier canción.</p>}
          </section>
        )}
      </main>

      {/* Pantalla completa de reproducción para PC (Desktop - Diseño Original) */}
      {expanded && current && (
        <section
          className="now-playing-screen desktop-now-playing desktop-only"
          style={{
            ["--bg-top" as any]: bgTop,
            ["--bg-bottom" as any]: bgBottom,
          }}
        >
          <div className="now-playing-top">
            <div className="context-title">{current.title}</div>
            <div className="top-actions">
              <button
                className={"top-action-btn" + (!karaokeMode ? " active" : "")}
                title="Portada"
                aria-pressed={!karaokeMode}
                onClick={() => setKaraokeMode(false)}
              >
                <SvgDisc />
              </button>
              <button className="top-action-btn" title="Video"><SvgVideo /></button>
              <button className="top-action-btn" title="Artista"><SvgUser /></button>
              <button
                className={"top-action-btn" + (karaokeMode ? " active" : "")}
                title={karaokeMode ? "Volver a portada" : "Letra / Karaoke"}
                aria-pressed={karaokeMode}
                onClick={() => setKaraokeMode((v) => !v)}
              >
                <SvgMic />
              </button>
              <button className="top-action-btn" title="Más opciones"><SvgMore /></button>
              <button className="minimize-btn" onClick={() => setExpanded(false)} title="Minimizar">
                <SvgCompress />
              </button>
            </div>
          </div>

          <div className={"now-playing-center" + (karaokeMode ? " is-karaoke" : "")}>
            {karaokeMode ? (
              <div className="karaoke-view" ref={karaokeBoxRef}>
                {lyrics.status === "loading" ? (
                  <p className="karaoke-status">Buscando letra…</p>
                ) : lyrics.status === "ok" ? (
                  <div className="karaoke-lines">
                    {lyrics.lines.map((line, i) => {
                      const isActive = lyrics.synced && i === activeLyricIdx;
                      const isPast = lyrics.synced && activeLyricIdx >= 0 && i < activeLyricIdx;
                      return (
                        <button
                          key={`k-${i}-${line.time}`}
                          ref={isActive ? activeKaraokeRef : undefined}
                          type="button"
                          className={
                            "karaoke-line" +
                            (isActive ? " active" : "") +
                            (isPast ? " past" : "") +
                            (lyrics.synced ? " clickable" : "")
                          }
                          onClick={() => {
                            if (lyrics.synced && line.time >= 0 && player.current?.seekTo) {
                              player.current.seekTo(line.time, true);
                              setPos(line.time);
                            }
                          }}
                          disabled={!lyrics.synced}
                        >
                          {line.text}
                        </button>
                      );
                    })}
                  </div>
                ) : (
                  <p className="karaoke-status">Letra no disponible para esta canción.</p>
                )}
              </div>
            ) : (
              <div className="now-playing-artwork" style={artworkStyle}>
                <img key={current.thumb} src={artwork.src} alt={current.title} referrerPolicy="no-referrer" decoding="async" />
              </div>
            )}
          </div>
        </section>
      )}

      {/* Pantalla completa de reproducción para Móvil (Diseño Mobile) */}
      {expanded && current && (
        <section
          className="now-playing-screen mobile-now-playing mobile-only"
          style={{
            ["--bg-top" as any]: bgTop,
            ["--bg-bottom" as any]: bgBottom,
          }}
        >
          {/* Barra superior del reproductor móvil */}
          <div className="player-top-bar">
            <button
              className="player-icon-btn"
              onClick={() => setExpanded(false)}
              aria-label="Minimizar"
              title="Minimizar"
            >
              <SvgChevronDown />
            </button>
            <div className="player-context">
              <small>REPRODUCIENDO DESDE ARTISTA</small>
              <b>{current.channel || "Música"}</b>
            </div>
            <button className="player-icon-btn" aria-label="Opciones" title="Opciones">
              <SvgMore />
            </button>
          </div>

          <div className="player-scroll-content">
            {/* Portada grande con bordes redondeados y sombra */}
            <div className="player-artwork-box" style={artworkStyle}>
              <img key={current.thumb} src={artwork.src} alt={current.title} referrerPolicy="no-referrer" decoding="async" />
            </div>

            {/* Botón Cambiar a video */}
            <div className="player-switch-video">
              <button
                className="switch-video-btn"
                onClick={() => alert("Modo video activado.")}
              >
                <SvgVideo />
                <span>Cambiar a video</span>
              </button>
            </div>

            {/* Metadatos: Título grande, Artista con badge [E] y botón (+) */}
            <div className="player-track-meta">
              <div className="meta-left">
                <h2 className="player-track-title">{current.title}</h2>
                <div className="player-track-sub">
                  <span className="explicit-badge">E</span>
                  <span>{current.channel}</span>
                </div>
              </div>
              <button
                className={"player-like-btn" + (isLiked(current.id) ? " on" : "")}
                onClick={() => toggleLike(current)}
                aria-label={isLiked(current.id) ? "Guardado en biblioteca" : "Añadir a biblioteca"}
              >
                {isLiked(current.id) ? <SvgCheckCircle /> : <SvgPlusCircle />}
              </button>
            </div>

            {/* Barra de progreso con slider y tiempos actuales */}
            <div className="player-seek-container">
              <input
                type="range"
                className="spotify-slider player-slider"
                min={0}
                max={dur || 1}
                step={1}
                value={pos}
                style={{
                  background: `linear-gradient(to right, #ffffff 0%, #ffffff ${progressPct}%, #4d4d4d ${progressPct}%, #4d4d4d 100%)`,
                }}
                aria-label="Progreso"
                onMouseDown={() => (seeking.current = true)}
                onTouchStart={() => (seeking.current = true)}
                onChange={(e) => setPos(+e.target.value)}
                onMouseUp={(e) => { player.current?.seekTo(+(e.target as HTMLInputElement).value, true); seeking.current = false; }}
                onTouchEnd={(e) => { player.current?.seekTo(+(e.target as HTMLInputElement).value, true); seeking.current = false; }}
              />
              <div className="player-times">
                <span>{fmt(pos)}</span>
                <span>{fmt(dur)}</span>
              </div>
            </div>

            {/* Controles de reproducción con botón Play gigante blanco */}
            <div className="player-controls-row">
              <button
                className={"player-ctrl-sub" + (shuffle ? " on" : "")}
                onClick={() => setShuffle(!shuffle)}
                aria-label="Aleatorio"
              >
                <SvgShuffle />
              </button>
              <button className="player-ctrl-skip" onClick={prev} aria-label="Anterior">
                <SvgPrev />
              </button>
              <button className="player-play-large" onClick={toggle} aria-label={playing ? "Pausar" : "Reproducir"}>
                {playing ? <SvgPause /> : <SvgPlay />}
              </button>
              <button className="player-ctrl-skip" onClick={next} aria-label="Siguiente">
                <SvgNext />
              </button>
              <button
                className={"player-ctrl-sub" + (repeat ? " on" : "")}
                onClick={() => setRepeat(!repeat)}
                aria-label="Repetir"
              >
                <SvgRepeat />
              </button>
            </div>

            {/* Utilidades inferiores: Dispositivos, Compartir, Cola */}
            <div className="player-utility-row">
              <button className="player-util-btn" title="Dispositivos">
                <SvgDevice />
              </button>
              <div className="player-util-right">
                <button className="player-util-btn" title="Compartir">
                  <SvgShare />
                </button>
                <button className="player-util-btn" title="Cola de reproducción">
                  <SvgQueue />
                </button>
              </div>
            </div>

            {/* Tarjeta de previsualización de Letra sincronizada en la parte inferior */}
            <div
              className="player-lyrics-card"
              style={{ background: `linear-gradient(155deg, ${bgTop}, ${bgBottom})` }}
              onClick={() => {
                if (lyrics.status === "ok") setKaraokeMode(true);
              }}
            >
              <div className="lyrics-card-header">
                <b>{lyrics.synced ? "Letra sincronizada" : "Letra"}</b>
                <div className="lyrics-actions">
                  <button
                    className="lyrics-icon-btn"
                    title="Expandir letra"
                    onClick={(e) => {
                      e.stopPropagation();
                      setKaraokeMode(true);
                    }}
                  >
                    <SvgExpand />
                  </button>
                </div>
              </div>
              {lyrics.status === "loading" ? (
                <p className="lyrics-preview-text muted">Buscando letra…</p>
              ) : lyrics.status === "ok" ? (
                <div className="mobile-lyrics-preview">
                  {(() => {
                    const start = lyrics.synced && activeLyricIdx >= 0 ? activeLyricIdx : 0;
                    return lyrics.lines.slice(start, start + 4).map((line, offset) => {
                      const idxLine = start + offset;
                      const isActive = lyrics.synced && idxLine === activeLyricIdx;
                      return (
                        <p
                          key={`mp-${idxLine}-${line.time}`}
                          className={"mobile-lyric-line" + (isActive ? " active" : "")}
                        >
                          {line.text}
                        </p>
                      );
                    });
                  })()}
                </div>
              ) : (
                <p className="lyrics-preview-text muted">Letra no disponible para esta canción.</p>
              )}
            </div>
          </div>

          {karaokeMode && (
            <div
              className="mobile-karaoke-overlay"
              style={{ background: `linear-gradient(180deg, ${bgTop} 0%, ${bgBottom} 100%)` }}
            >
              <div className="mobile-karaoke-top">
                <div className="mobile-karaoke-meta">
                  <b>{current.title}</b>
                  <small>{current.channel}</small>
                </div>
                <button
                  className="player-icon-btn"
                  onClick={() => setKaraokeMode(false)}
                  aria-label="Cerrar letra"
                  title="Cerrar letra"
                >
                  <SvgChevronDown />
                </button>
              </div>
              <div className="mobile-karaoke-scroll">
                {lyrics.status === "loading" ? (
                  <p className="karaoke-status">Buscando letra…</p>
                ) : lyrics.status === "ok" ? (
                  <div className="karaoke-lines">
                    {lyrics.lines.map((line, i) => {
                      const isActive = lyrics.synced && i === activeLyricIdx;
                      const isPast = lyrics.synced && activeLyricIdx >= 0 && i < activeLyricIdx;
                      return (
                        <button
                          key={`mk-${i}-${line.time}`}
                          type="button"
                          className={
                            "karaoke-line mobile" +
                            (isActive ? " active" : "") +
                            (isPast ? " past" : "") +
                            (lyrics.synced ? " clickable" : "")
                          }
                          onClick={() => {
                            if (lyrics.synced && line.time >= 0 && player.current?.seekTo) {
                              player.current.seekTo(line.time, true);
                              setPos(line.time);
                            }
                          }}
                          disabled={!lyrics.synced}
                        >
                          {line.text}
                        </button>
                      );
                    })}
                  </div>
                ) : (
                  <p className="karaoke-status">Letra no disponible para esta canción.</p>
                )}
              </div>
            </div>
          )}
        </section>
      )}

      {current && !expanded && (
        <div className="mobile-mini-player" style={{ background: `linear-gradient(100deg, ${bgBottom}, #17191b 85%)` }}>
          <div className="mini-player-body">
            <button className="track-summary" onClick={() => setExpanded(true)} title="Ampliar reproductor">
              <img src={artwork.src} style={artworkStyle} alt="" referrerPolicy="no-referrer" decoding="async" />
              <span className="meta">
                <b>{current.title}</b>
                <small>{current.channel}</small>
              </span>
            </button>
            <button
              className="ctrl-btn"
              onClick={() => toggleLike(current)}
              aria-label="Me gusta"
              aria-pressed={isLiked(current.id)}
            >
              <SvgHeart on={isLiked(current.id)} />
            </button>
            <button
              className="mini-play-btn"
              onClick={toggle}
              aria-label={playing ? "Pausar" : "Reproducir"}
            >
              {playing ? <SvgPause /> : <SvgPlay />}
            </button>
          </div>
          <div className="mini-progress-track"><div style={{ width: `${progressPct}%` }} /></div>
        </div>
      )}

      {/* Barra de navegación inferior móvil estilo Spotify */}
      <nav className="mobile-nav-bar">
        <button
          className={"mobile-nav-btn" + (mobileTab === "home" && view !== "liked" && view !== "album" ? " active" : "")}
          onClick={() => {
            setMobileTab("home");
            resetSearch();
          }}
        >
          <SvgHome />
          <span>Inicio</span>
        </button>

        <button
          className={"mobile-nav-btn" + (mobileTab === "search" ? " active" : "")}
          onClick={() => {
            setMobileTab("search");
            setView("search");
          }}
        >
          <SvgSearch />
          <span>Buscar</span>
        </button>

        <button
          className={"mobile-nav-btn" + (mobileTab === "library" || view === "liked" ? " active" : "")}
          onClick={() => {
            setMobileTab("library");
          }}
        >
          <SvgLibrary />
          <span>Tu biblioteca</span>
        </button>

        <button
          className="mobile-nav-btn"
          onClick={() => {
            setView("liked");
            setMobileTab("library");
          }}
        >
          <SvgPlus />
          <span>Crear</span>
        </button>
      </nav>

      <footer
        className="bar desktop-bar"
        aria-label="Reproductor"
        style={{ "--cover-color": current ? bgTop : "transparent" } as React.CSSProperties}
      >
        <div className="now">
          {current ? (
            <>
              <button
                className="track-summary"
                onClick={() => setExpanded(!expanded)}
                aria-expanded={expanded}
                aria-label={`${expandLabel} · ${current.title} · ${current.channel}`}
                title={`${current.title} · ${current.channel}`}
              >
                <span className="now-cover-wrap" style={artworkStyle}>
                  <img src={artwork.src} alt="" referrerPolicy="no-referrer" decoding="async" />
                  <span className="cover-expand-overlay">
                    {expanded ? <SvgCompress /> : <SvgExpand />}
                  </span>
                </span>
                <span className="meta">
                  <span className="track-heading">
                    {playing && <span className="equalizer" aria-hidden="true"><i /><i /><i /><i /></span>}
                    <b>{current.title}</b>
                  </span>
                  <small>{current.channel}</small>
                </span>
              </button>
              <button
                className="ctrl-btn like-btn"
                onClick={() => toggleLike(current)}
                aria-pressed={isLiked(current.id)}
                aria-label="Me gusta"
                title={isLiked(current.id) ? "Quitar de me gusta" : "Guardar en me gusta"}
              >
                <SvgHeart on={isLiked(current.id)} />
              </button>
            </>
          ) : (
            <div className="track-summary">
              <span className="now-cover-wrap"><SvgDisc /></span>
              <span className="meta"><b>Sin reproducción</b><small>Elige una canción</small></span>
            </div>
          )}
        </div>

        <div className="ctrl">
          <div className="btns">
            <button
              className={"ctrl-btn" + (shuffle ? " on" : "")}
              onClick={() => setShuffle(!shuffle)}
              disabled={!current}
              title={shuffle ? "Desactivar aleatorio" : "Activar aleatorio"}
              aria-label="Aleatorio"
              aria-pressed={shuffle}
            >
              <SvgShuffle />
            </button>
            <button className="ctrl-btn skip" onClick={prev} disabled={!current} aria-label="Anterior">
              <SvgPrev />
            </button>
            <button className="ctrl-btn pp" onClick={toggle} disabled={!current} aria-label={playing ? "Pausar" : "Reproducir"}>
              {playing ? <SvgPause /> : <SvgPlay />}
            </button>
            <button className="ctrl-btn skip" onClick={next} disabled={!current || (!shuffle && idx >= queue.length - 1)} aria-label="Siguiente">
              <SvgNext />
            </button>
            <button
              className={"ctrl-btn" + (repeat ? " on" : "")}
              onClick={() => setRepeat(!repeat)}
              disabled={!current}
              title={repeat ? "Desactivar repetir" : "Repetir canción"}
              aria-label="Repetir"
              aria-pressed={repeat}
            >
              <SvgRepeat />
            </button>
          </div>

          <div className="seek">
            <span>{fmt(pos)}</span>
            <input
              type="range"
              className="bar-slider"
              min={0}
              max={dur || 1}
              step={1}
              value={pos}
              disabled={!current || !dur}
              style={{ "--fill": `${progressPct}%` } as React.CSSProperties}
              aria-label="Progreso"
              aria-valuetext={`${fmt(pos)} de ${fmt(dur)}`}
              onPointerDown={(e) => {
                e.currentTarget.setPointerCapture(e.pointerId);
                seeking.current = true;
              }}
              onChange={(e) => {
                const value = e.currentTarget.valueAsNumber;
                setPos(value);
                if (!seeking.current) player.current?.seekTo(value, true);
              }}
              onPointerUp={(e) => {
                player.current?.seekTo(e.currentTarget.valueAsNumber, true);
                seeking.current = false;
              }}
              onLostPointerCapture={() => { seeking.current = false; }}
            />
            <span>{fmt(dur)}</span>
          </div>
        </div>

        <div className="vol">
          <button
            className="ctrl-btn"
            onClick={() => changeVolume(vol ? 0 : lastVolume.current)}
            title={vol ? "Silenciar" : "Activar sonido"}
            aria-label={vol ? "Silenciar" : "Activar sonido"}
          >
            <SvgVolume muted={vol === 0} />
          </button>
          <input
            type="range"
            className="bar-slider"
            min={0}
            max={100}
            value={vol}
            style={{ "--fill": `${vol}%` } as React.CSSProperties}
            onChange={(e) => changeVolume(e.currentTarget.valueAsNumber)}
            aria-label="Volumen"
            aria-valuetext={`${vol}%`}
          />
          <span className="volume-value" aria-hidden="true">{vol}%</span>
          <span className="bar-divider" aria-hidden="true" />
          <button
            className="ctrl-btn expand-btn"
            onClick={() => setExpanded(!expanded)}
            disabled={!current}
            title={expandLabel}
            aria-expanded={expanded}
            aria-label={expandLabel}
          >
            {expanded ? <SvgCompress /> : <SvgExpand />}
          </button>
        </div>
      </footer>

      {/* Modal de Información de Cuenta / Perfil */}
      {showProfileModal && (
        <div className="modal-backdrop" onClick={() => setShowProfileModal(false)}>
          <div className="profile-modal" onClick={(e) => e.stopPropagation()}>
            <div className="modal-top">
              <div className="modal-avatar">{userInitial}</div>
              <div>
                <span className="profile-badge">Perfil de usuario</span>
                <h2>{userName}</h2>
                <p className="profile-meta">Cuenta activa • Plan Premium Ilimitado</p>
              </div>
            </div>

            <div className="modal-body">
              <label>Nombre de cuenta</label>
              <div className="profile-name-edit">
                <input
                  type="text"
                  value={userName}
                  onChange={(e) => {
                    const val = e.target.value;
                    setUserName(val);
                    setUserInitial(val.trim() ? val.trim().charAt(0).toUpperCase() : "C");
                    localStorage.setItem("yt_username", val);
                  }}
                  placeholder="Tu nombre de usuario"
                />
              </div>

              <div className="profile-stats">
                <div className="stat-card">
                  <b>{liked.length}</b>
                  <small>Canciones favoritas</small>
                </div>
                <div className="stat-card">
                  <b>{recents.length}</b>
                  <small>En biblioteca</small>
                </div>
                <div className="stat-card">
                  <b>Ilimitado</b>
                  <small>Sin límites de API</small>
                </div>
              </div>
            </div>

            <div className="modal-footer">
              <button className="modal-close-btn" onClick={() => setShowProfileModal(false)}>
                Guardar y cerrar
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Reproductor invisible en segundo plano para el audio */}
      <div className="hidden-player"><div id="yt" /></div>
    </div>
  );
}
