import { getAlbumTracks, isAlbumId } from "../shared/music";

export const config = {
  runtime: "edge",
};

export default async function handler(req: Request) {
  const url = new URL(req.url);
  const id = url.searchParams.get("id") || "";
  const artist = url.searchParams.get("artist")?.trim();
  if (!isAlbumId(id) || !artist) {
    return Response.json({ error: "Se requiere un álbum oficial y su artista" }, { status: 400 });
  }

  try {
    const tracks = await getAlbumTracks(id, artist);
    return new Response(JSON.stringify(tracks), {
      status: 200,
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        "Cache-Control": "public, max-age=600, s-maxage=3600, stale-while-revalidate=86400",
      },
    });
  } catch (e: any) {
    return new Response(JSON.stringify({ error: e.message || "Error al cargar el álbum" }), {
      status: 500,
      headers: { "Content-Type": "application/json; charset=utf-8" },
    });
  }
}
