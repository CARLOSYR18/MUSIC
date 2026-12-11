import { pickThumb } from "./thumbs";

const USER_AGENT =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36";

const CLIENT_CONTEXT = {
  client: {
    clientName: "WEB",
    clientVersion: "2.20240101.00.00",
    hl: "es",
    gl: "PE",
  },
};

export type SuggestArtist = {
  id: string;
  name: string;
  avatar: string;
  subsText?: string;
};

export type SuggestTrack = {
  id: string;
  title: string;
  channel: string;
  thumb: string;
};

export type SuggestPayload = {
  suggestions: string[];
  artist: SuggestArtist | null;
  track: SuggestTrack | null;
};

const EMPTY: SuggestPayload = { suggestions: [], artist: null, track: null };

function timeoutSignal(ms: number) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), ms);
  return { signal: controller.signal, clear: () => clearTimeout(timer) };
}

async function queryYouTube(endpoint: string, body: Record<string, unknown>) {
  const timeout = timeoutSignal(5000);
  try {
    const res = await fetch(`https://www.youtube.com/youtubei/v1/${endpoint}`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "User-Agent": USER_AGENT,
      },
      body: JSON.stringify({ context: CLIENT_CONTEXT, ...body }),
      signal: timeout.signal,
    });
    if (!res.ok) throw new Error(`YouTube responded with ${res.status}`);
    return res.json();
  } finally {
    timeout.clear();
  }
}

async function fetchTextSuggestions(q: string): Promise<string[]> {
  const url = `https://suggestqueries.google.com/complete/search?client=firefox&ds=yt&hl=es&gl=PE&q=${encodeURIComponent(q)}`;
  const timeout = timeoutSignal(4000);
  try {
    const res = await fetch(url, {
      headers: { "User-Agent": USER_AGENT, Accept: "application/json" },
      signal: timeout.signal,
    });
    if (!res.ok) return [];

    const data: any = await res.json();
    const values = Array.isArray(data?.[1]) ? data[1] : [];
    return values
      .filter((value: unknown): value is string => typeof value === "string")
      .map((value: string) => value.trim())
      .filter((value: string) => value.length > 0 && value.toLowerCase() !== q.toLowerCase())
      .slice(0, 6);
  } finally {
    timeout.clear();
  }
}

function searchContents(data: any): any[] {
  return (
    data?.contents?.twoColumnSearchResultsRenderer?.primaryContents?.sectionListRenderer?.contents?.[0]
      ?.itemSectionRenderer?.contents || []
  );
}

function extractArtist(contents: any[]): SuggestArtist | null {
  for (const item of contents) {
    if (item.officialCardViewModel) {
      const header = item.officialCardViewModel.header?.pageHeaderViewModel;
      const name = header?.title?.dynamicTextViewModel?.text?.content || "";
      const avatar = header?.image?.contentPreviewImageViewModel?.image?.sources?.[0]?.url || "";
      const id =
        header?.title?.dynamicTextViewModel?.rendererContext?.commandContext?.onTap?.innertubeCommand
          ?.browseEndpoint?.browseId || "";
      if (name) return { id, name, avatar, subsText: "Artista oficial" };
    }

    if (item.channelRenderer) {
      const channel = item.channelRenderer;
      const thumbs = channel.thumbnail?.thumbnails || [];
      const name = channel.title?.simpleText || "";
      if (name) {
        return {
          id: channel.channelId || "",
          name,
          avatar: pickThumb(thumbs, 160),
          subsText: channel.videoCountText?.simpleText || "",
        };
      }
    }
  }
  return null;
}

function extractTrack(contents: any[]): SuggestTrack | null {
  for (const item of contents) {
    if (!item.videoRenderer) continue;
    const video = item.videoRenderer;
    const thumbs = video.thumbnail?.thumbnails || [];
    return {
      id: video.videoId || "",
      title: video.title?.runs?.[0]?.text || "",
      channel:
        video.ownerText?.runs?.[0]?.text || video.shortBylineText?.runs?.[0]?.text || "",
      thumb: pickThumb(thumbs),
    };
  }
  return null;
}

export async function getSuggestions(query: string): Promise<SuggestPayload> {
  const q = query.trim().slice(0, 80);
  if (!q) return EMPTY;

  const [suggestResult, searchResult] = await Promise.allSettled([
    fetchTextSuggestions(q),
    queryYouTube("search", { query: q }),
  ]);

  const suggestions = suggestResult.status === "fulfilled" ? suggestResult.value : [];

  if (searchResult.status !== "fulfilled") {
    return { suggestions, artist: null, track: null };
  }

  const contents = searchContents(searchResult.value);
  return {
    suggestions,
    artist: extractArtist(contents),
    track: extractTrack(contents),
  };
}
