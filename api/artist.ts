import { pickThumb } from "../shared/thumbs";
import { getAlbums } from "../shared/music";

export const config = {
  runtime: "edge",
};

const CACHE_TTL = 10 * 60 * 1000;
const ytCache = new Map<string, { at: number; data: any }>();

async function queryYouTube(endpoint: string, body: any) {
  const key = endpoint + ":" + JSON.stringify(body);
  const hit = ytCache.get(key);
  if (hit && Date.now() - hit.at < CACHE_TTL) return hit.data;

  const res = await fetch(`https://www.youtube.com/youtubei/v1/${endpoint}`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "User-Agent":
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
    },
    body: JSON.stringify({
      context: {
        client: {
          clientName: "WEB",
          clientVersion: "2.20240101.00.00",
          hl: "es",
          gl: "PE",
        },
      },
      ...body,
    }),
  });
  if (!res.ok) throw new Error(`YouTube responded with ${res.status}`);
  const data = await res.json();
  ytCache.set(key, { at: Date.now(), data });
  return data;
}

export default async function handler(req: Request) {
  const url = new URL(req.url);
  const q = url.searchParams.get("q") || "";

  try {
    const searchData = await queryYouTube("search", { query: q });
    const contents =
      searchData.contents?.twoColumnSearchResultsRenderer?.primaryContents?.sectionListRenderer?.contents?.[0]?.itemSectionRenderer?.contents || [];

    let artist: any = null;
    const top: any[] = [];

    for (const item of contents) {
      if (item.officialCardViewModel && !artist) {
        const h = item.officialCardViewModel.header?.pageHeaderViewModel;
        const name = h?.title?.dynamicTextViewModel?.text?.content || "";
        const img = h?.image?.contentPreviewImageViewModel?.image?.sources?.[0]?.url || "";
        const id =
          h?.title?.dynamicTextViewModel?.rendererContext?.commandContext?.onTap?.innertubeCommand?.browseEndpoint?.browseId || "";
        artist = {
          id,
          name,
          avatar: img,
          subsText: "Artista oficial",
        };
      } else if (item.channelRenderer && !artist) {
        const c = item.channelRenderer;
        const thumbs = c.thumbnail?.thumbnails || [];
        artist = {
          id: c.channelId,
          name: c.title?.simpleText || "",
          avatar: pickThumb(thumbs, 160),
          subsText: c.videoCountText?.simpleText || "",
        };
      }

      if (item.videoRenderer && top.length < 10) {
        const v = item.videoRenderer;
        const thumbs = v.thumbnail?.thumbnails || [];
        top.push({
          id: v.videoId,
          title: v.title?.runs?.[0]?.text || "",
          channel: v.ownerText?.runs?.[0]?.text || v.shortBylineText?.runs?.[0]?.text || "",
          thumb: pickThumb(thumbs),
          views: v.viewCountText?.simpleText || "",
          duration: v.lengthText?.simpleText || "",
        });
      }
    }

    const discography = artist ? getAlbums(artist).catch(() => null) : [];
    if (artist?.id) {
      try {
        const chData = await queryYouTube("browse", { browseId: artist.id });
        const ph = chData.header?.pageHeaderRenderer?.content?.pageHeaderViewModel;
        const c4 = chData.header?.c4TabbedHeaderRenderer;
        const bannerSources =
          ph?.banner?.imageBannerViewModel?.image?.sources ||
          c4?.banner?.thumbnails ||
          [];
        if (bannerSources.length > 0) {
          artist.banner = bannerSources[bannerSources.length - 1]?.url || "";
        }
        const avatarSources =
          ph?.image?.decoratedAvatarViewModel?.avatar?.avatarViewModel?.image?.sources ||
          c4?.avatar?.thumbnails ||
          [];
        if (avatarSources.length > 0 && !artist.avatar) {
          artist.avatar = pickThumb(avatarSources, 160);
        }
      } catch {}
    }

    const albums = await discography;
    return new Response(JSON.stringify({ artist: artist ? { channel: artist, top, albums: albums ?? [] } : null }), {
      status: 200,
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        "Cache-Control": albums ? "public, max-age=600, s-maxage=3600, stale-while-revalidate=86400" : "no-store",
      },
    });
  } catch (e: any) {
    return new Response(JSON.stringify({ error: e.message || "Error al buscar artista" }), {
      status: 500,
      headers: { "Content-Type": "application/json; charset=utf-8" },
    });
  }
}
