import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { Plus, Users } from "lucide-react";
import { EmptyState, PageHeader, PageSkeleton } from "@/components/bits";
import { PlayersBrowser, type PlayerCardData } from "@/components/players-browser";
import { count } from "@/lib/format";
import { getAccess } from "@/server/auth";
import { getClub } from "@/server/data";

export const metadata: Metadata = { title: "Игроки" };

export default function PlayersPage() {
  return (
    <Suspense fallback={<PageSkeleton rows={6} />}>
      <PlayersContent />
    </Suspense>
  );
}

async function PlayersContent() {
  const [club, access] = await Promise.all([getClub(), getAccess()]);
  const cards: PlayerCardData[] = club.players.map((p) => {
    const s = club.stats.get(p.id)!;
    return {
      id: p.id,
      firstName: p.firstName,
      lastName: p.lastName,
      gender: p.gender,
      ntrp: p.ntrp,
      hand: p.hand,
      photoVersion: p.photoVersion,
      archived: p.archived,
      rating: s.rating,
      ratingRank: s.ratingRank,
      lastChange: s.lastChange,
      tournaments: s.tournaments,
      matches: s.matches,
      wins: s.wins,
      titles: s.titles.length,
    };
  });
  const active = cards.filter((c) => !c.archived).length;

  const addButton = access.admin ? (
    <Link href="/players/new" className="btn btn-primary">
      <Plus className="size-4" aria-hidden />
      Добавить игрока
    </Link>
  ) : null;

  return (
    <>
      <PageHeader
        title="Игроки"
        subtitle={active > 0 ? `В клубе ${count(active, "игрок", "игрока", "игроков")}` : undefined}
        action={addButton}
      />
      {cards.length === 0 ? (
        <EmptyState
          icon={<Users className="size-6" aria-hidden />}
          title="Пока нет ни одного игрока"
          text="Добавьте участников клуба — имя, пол и уровень. После этого их можно включать в турниры."
          action={addButton}
        />
      ) : (
        <PlayersBrowser players={cards} />
      )}
    </>
  );
}
