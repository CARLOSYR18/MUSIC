import { defineConfig, Plugin } from "vite";
import react from "@vitejs/plugin-react";
import { getSuggestions } from "./shared/suggest";
import { pickThumb } from "./shared/thumbs";
import artistHandler from "./api/artist";
import playlistHandler from "./api/playlist";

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

          if (endpoint === "/api/artist" || endpoint === "/api/playlist") {
            const handler = endpoint === "/api/artist" ? artistHandler : playlistHandler;
            const response = await handler(new Request(url));
            res.statusCode = response.status;
            response.headers.forEach((value, name) => res.setHeader(name, value));
            res.end(await response.text());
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
