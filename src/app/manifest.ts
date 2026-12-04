import type { MetadataRoute } from "next";
import { CLUB_NAME, CLUB_SHORT } from "@/lib/labels";

/** Позволяет добавить сайт на главный экран телефона как приложение. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: `${CLUB_SHORT} — ${CLUB_NAME}`,
    short_name: CLUB_SHORT,
    description: "Турниры, результаты и рейтинг теннисного клуба друзей.",
    start_url: "/",
    display: "standalone",
    background_color: "#f2f4ee",
    theme_color: "#0a3d2b",
    lang: "ru",
    icons: [{ src: "/icon.svg", sizes: "any", type: "image/svg+xml" }],
  };
}
