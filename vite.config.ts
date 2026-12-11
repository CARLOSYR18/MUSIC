import { defineConfig, Plugin } from "vite";
import react from "@vitejs/plugin-react";
import { getSuggestions } from "./shared/suggest";
import { pickThumb } from "./shared/thumbs";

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

function youtubeApiPlugin(): Plugin {
  return {
    name: "youtube-api-plugin",
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        if (!req.url?.startsWith("/api/")) return next();

        const url = new URL(req.url, "http://localhost");
        const endpoint = url.pathname;
        const q = url.searchParams.get("q") || "";

        res.setHeader("Content-Type", "application/json; charset=utf-8");
        res.setHeader("Cache-Control", "public, max-age=600, stale-while-revalidate=86400");

        try {
          if (endpoint === "/api/suggest") {
            const data = await getSuggestions(q);
            res.end(JSON.stringify(data));
            return;
          }

          if (endpoint === "/api/search") {
            const data = await queryYouTube("search", { query: q });
            const contents =
              data.contents?.twoColumnSearchResultsRenderer?.primaryContents?.sectionListRenderer?.contents?.[0]?.itemSectionRenderer?.contents || [];

            const videos: any[] = [];
            for (const item of contents) {
              if (item.videoRenderer) {
                const v = item.videoRenderer;
                const thumbs = v.thumbnail?.thumbnails || [];
                videos.push({
                  id: v.videoId,
                  title: v.title?.runs?.[0]?.text || "",
                  channel: v.ownerText?.runs?.[0]?.text || v.shortBylineText?.runs?.[0]?.text || "",
                  thumb: pickThumb(thumbs),
                });
              }
            }
            res.end(JSON.stringify(videos));
            return;
          }

          if (endpoint === "/api/artist") {
            const [searchData, albumData] = await Promise.all([
              queryYouTube("search", { query: q }),
              queryYouTube("search", { query: q + " album" }).catch(() => ({})),
            ]);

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

            // Albums / playlists
            const albumContents =
              albumData.contents?.twoColumnSearchResultsRenderer?.primaryContents?.sectionListRenderer?.contents?.[0]?.itemSectionRenderer?.contents || [];

            const albums: any[] = [];
            const yearOf = (s: string) => (s.match(/\b(19|20)\d{2}\b/) || [])[0] || "";
            for (const item of albumContents) {
              if (item.lockupViewModel && item.lockupViewModel.contentType === "LOCKUP_CONTENT_TYPE_PLAYLIST") {
                const l = item.lockupViewModel;
                const thumbs = l.contentImage?.collectionThumbnailViewModel?.primaryThumbnail?.thumbnailViewModel?.image?.sources || [];
                const title = (l.metadata?.lockupMetadataViewModel?.title?.content || "").replace(/^(album|álbum)\s*-\s*/i, "");
                albums.push({
                  id: l.contentId,
                  title,
                  thumb: pickThumb(thumbs),
                  year: yearOf(title),
                });
              } else if (item.playlistRenderer) {
                const p = item.playlistRenderer;
                const thumbs = p.thumbnails?.[0]?.thumbnails || [];
                const title = (p.title?.simpleText || "").replace(/^(album|álbum)\s*-\s*/i, "");
                albums.push({
                  id: p.playlistId,
                  title,
                  thumb: pickThumb(thumbs),
                  year: yearOf(title),
                });
              }
            }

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

            res.end(JSON.stringify({ artist: artist ? { channel: artist, top, albums } : null }));
            return;
          }

          if (endpoint === "/api/playlist") {
            const id = url.searchParams.get("id") || "";
            const browseId = id.startsWith("VL") ? id : "VL" + id;
            const data = await queryYouTube("browse", { browseId });

            const sectionContents =
              data.contents?.twoColumnBrowseResultsRenderer?.tabs?.[0]?.tabRenderer?.content?.sectionListRenderer?.contents?.[0]?.itemSectionRenderer?.contents || [];

            const items: any[] = [];
            for (const entry of sectionContents) {
              if (entry.playlistVideoListRenderer?.contents) {
                items.push(...entry.playlistVideoListRenderer.contents);
              } else {
                items.push(entry);
              }
            }

            const tracks: any[] = [];
            for (const item of items) {
              if (item.playlistVideoRenderer) {
                const v = item.playlistVideoRenderer;
                const thumbs = v.thumbnail?.thumbnails || [];
                tracks.push({
                  id: v.videoId,
                  title: v.title?.runs?.[0]?.text || "",
                  channel: v.shortBylineText?.runs?.[0]?.text || "",
                  thumb: pickThumb(thumbs),
                });
              } else if (item.lockupViewModel) {
                const l = item.lockupViewModel;
                const thumbs = l.contentImage?.thumbnailViewModel?.image?.sources || [];
                tracks.push({
                  id: l.contentId,
                  title: l.metadata?.lockupMetadataViewModel?.title?.content || "",
                  channel: l.metadata?.lockupMetadataViewModel?.metadata?.contentMetadataViewModel?.metadataRows?.[0]?.metadataParts?.[0]?.text?.content || "",
                  thumb: pickThumb(thumbs),
                });
              }
            }
            res.end(JSON.stringify(tracks));
            return;
          }

          next();
        } catch (err: any) {
          console.error("Internal API error:", err);
          res.statusCode = 500;
          res.end(JSON.stringify({ error: err?.message || "Error interno al buscar" }));
        }
      });
    },
  };
}

export default defineConfig({
  plugins: [react(), youtubeApiPlugin()],
});
