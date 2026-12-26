import { pickThumb } from "./thumbs";

export type Album = { id: string; title: string; thumb: string; year: string; artist: string };
type Track = { id: string; title: string; channel: string; thumb: string };
type Run = { text?: string; navigationEndpoint?: { browseEndpoint?: { browseId?: string } } };

const label = (value?: { runs?: Run[] }) => value?.runs?.map(r => r.text).join("").trim() || "";
const normalize = (text: string) => text.normalize("NFC").trim().replace(/\s+/g, " ").toLowerCase();

export function isAlbumId(id: string) {
  return /^MPRE[a-zA-Z0-9_-]+$/.test(id);
}

async function browse(browseId: string, params?: string) {
  const response = await fetch("https://music.youtube.com/youtubei/v1/browse?prettyPrint=false", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
    },
    body: JSON.stringify({
      context: { client: { clientName: "WEB_REMIX", clientVersion: "1.20251110.03.00", hl: "es", gl: "PE" } },
      browseId, params,
    }),
    signal: AbortSignal.timeout(8000),
  });
  if (!response.ok) throw new Error(`YouTube Music respondió con ${response.status}`);
  return response.json();
}

function sections(data: any): any[] {
  return data.contents?.singleColumnBrowseResultsRenderer?.tabs?.[0]?.tabRenderer?.content?.sectionListRenderer?.contents || [];
}

function parseAlbums(items: any[], artist: string): Album[] {
  const albums: Album[] = [];
  const ids = new Set<string>();
  const releases = new Set<string>();
  for (const item of items) {
    const card = item.musicTwoRowItemRenderer;
    const endpoint = card?.navigationEndpoint?.browseEndpoint;
    const id = endpoint?.browseId;
    const type = endpoint?.browseEndpointContextSupportedConfigs?.browseEndpointContextMusicConfig?.pageType;
    if (!isAlbumId(id) || (type && type !== "MUSIC_PAGE_TYPE_ALBUM")) continue;
    const title = label(card.title);
    const thumb = pickThumb(card.thumbnailRenderer?.musicThumbnailRenderer?.thumbnail?.thumbnails);
    const year = label(card.subtitle).match(/\b(?:19|20)\d{2}\b/)?.[0] || "";
    const key = normalize(title) + ":" + year;
    if (!title || !thumb || ids.has(id) || releases.has(key)) continue;
    ids.add(id);
    releases.add(key);
    albums.push({ id, title, thumb, year, artist });
  }
  return albums;
}

export async function getAlbums(artist: { id: string; name: string }): Promise<Album[]> {
  if (!artist.id || !artist.name) return [];
  const data = await browse(artist.id);
  // Solo el estante de álbumes del canal. «Destacado en» también contiene discos.
  const shelf = sections(data)
    .map(section => section.musicCarouselShelfRenderer)
    .find(row => /^(álbumes|albums)$/i.test(label(row?.header?.musicCarouselShelfBasicHeaderRenderer?.title)));
  if (!shelf) return [];
  const header = shelf.header.musicCarouselShelfBasicHeaderRenderer;
  const more = header.moreContentButton?.buttonRenderer?.navigationEndpoint?.browseEndpoint
    || header.title.runs?.[0]?.navigationEndpoint?.browseEndpoint;
  if (more?.browseId) {
    const full = await browse(more.browseId, more.params).catch(() => null);
    const grid = full && sections(full).find(section => section.gridRenderer)?.gridRenderer;
    const albums = parseAlbums(grid?.items || [], artist.name);
    if (albums.length) return albums;
  }
  return parseAlbums(shelf.contents || [], artist.name);
}

export async function getAlbumTracks(id: string, artist: string): Promise<Track[]> {
  const data = await browse(id);
  const page = data.contents?.twoColumnBrowseResultsRenderer;
  const header = page?.tabs?.[0]?.tabRenderer?.content?.sectionListRenderer?.contents?.[0]?.musicResponsiveHeaderRenderer;
  const credits: Run[] = header?.straplineTextOne?.runs || [];
  const owner = credits.find(run => normalize(run.text || "") === normalize(artist));
  if (!owner) return [];
  // El canal de YouTube y el perfil musical pueden tener IDs distintos.
  const musicId = owner.navigationEndpoint?.browseEndpoint?.browseId;
  const thumb = pickThumb(header.thumbnail?.musicThumbnailRenderer?.thumbnail?.thumbnails);
  const shelf = page.secondaryContents?.sectionListRenderer?.contents?.find((section: any) => section.musicShelfRenderer)?.musicShelfRenderer;
  const tracks: Track[] = [];
  const seen = new Set<string>();
  for (const item of shelf?.contents || []) {
    const row = item.musicResponsiveListItemRenderer;
    const videoId = row?.playlistItemData?.videoId;
    if (!videoId || seen.has(videoId)) continue;
    const column = (index: number) => row.flexColumns?.[index]?.musicResponsiveListItemFlexColumnRenderer?.text;
    const title = label(column(0));
    const byline = column(1);
    // Algunos discos conjuntos solo indican los intérpretes en la cabecera.
    if (label(byline) && !byline.runs.some((run: Run) => {
      const creditId = run.navigationEndpoint?.browseEndpoint?.browseId;
      return musicId && creditId ? creditId === musicId : normalize(run.text || "") === normalize(artist);
    })) continue;
    if (!title) continue;
    seen.add(videoId);
    tracks.push({ id: videoId, title, channel: label(byline) || label(header.straplineTextOne), thumb });
  }
  return tracks;
}
