import { eq } from "drizzle-orm";
import { getDb } from "@/db/client";
import { playerPhotos } from "@/db/schema";

/** Отдаёт фото игрока из базы. Адрес содержит версию (?v=…), поэтому кэшируем надолго. */
export async function GET(_request: Request, ctx: RouteContext<"/api/photo/[id]">) {
  const { id } = await ctx.params;
  const playerId = Number(id);
  if (!Number.isInteger(playerId)) return new Response("Not found", { status: 404 });

  const db = await getDb();
  const [photo] = await db.select().from(playerPhotos).where(eq(playerPhotos.playerId, playerId));
  if (!photo) return new Response("Not found", { status: 404 });

  return new Response(new Uint8Array(photo.data), {
    headers: {
      "Content-Type": photo.mime,
      "Cache-Control": "public, max-age=31536000, immutable",
    },
  });
}
