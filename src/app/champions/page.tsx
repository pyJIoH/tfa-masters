import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { Trophy } from "lucide-react";
import { Avatar, DivisionDot, EmptyState, PageHeader, PageSkeleton, SectionTitle } from "@/components/bits";
import { competitorLabel } from "@/lib/club";
import { count, formatDateLong, fullName } from "@/lib/format";
import { kindOf } from "@/lib/labels";
import { getClub } from "@/server/data";

export const metadata: Metadata = { title: "Зал славы" };

export default function ChampionsPage() {
  return (
    <>
      <PageHeader title="Зал славы" subtitle="Победители всех турниров клуба" />
      <Suspense fallback={<PageSkeleton rows={4} />}>
        <Champions />
      </Suspense>
    </>
  );
}

async function Champions() {
  const club = await getClub();
  const completed = club.tournaments.filter(
    (t) => t.tournament.status === "completed" && t.divisions.some((d) => d.awards.length > 0),
  );

  if (completed.length === 0) {
    return (
      <EmptyState
        icon={<Trophy className="size-6" aria-hidden />}
        title="Первые имена появятся совсем скоро"
        text="Здесь будут победители каждого завершённого турнира и те, у кого больше всего титулов."
      />
    );
  }

  const titled = [...club.stats.values()]
    .filter((s) => s.titles.length > 0)
    .sort((a, b) => b.titles.length - a.titles.length || b.rating - a.rating)
    .slice(0, 6);

  return (
    <div className="space-y-10">
      {titled.length > 0 && (
        <section>
          <SectionTitle>Больше всего титулов</SectionTitle>
          <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {titled.map((s) => {
              const p = club.playersById.get(s.playerId)!;
              return (
                <li key={p.id}>
                  <Link href={`/players/${p.id}`} className="card hover:border-gold/50 flex items-center gap-3.5 p-4 transition">
                    <Avatar player={p} size="lg" />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[15px] font-bold">{fullName(p)}</span>
                      <span className="text-gold mt-1 inline-flex items-center gap-1.5 text-sm font-bold">
                        <Trophy className="size-4" aria-hidden />
                        {count(s.titles.length, "титул", "титула", "титулов")}
                      </span>
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      <section>
        <SectionTitle>По турнирам</SectionTitle>
        <ol className="space-y-3">
          {completed.map((view) => (
            <li key={view.tournament.id} className="card p-4 sm:p-5">
              <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
                <Link href={`/tournaments/${view.tournament.id}`} className="font-display hover:text-brand text-lg font-semibold transition">
                  {view.tournament.name}
                </Link>
                <span className="text-muted text-xs">
                  <span className="first-letter:uppercase">{formatDateLong(view.tournament.date)}</span> ·{" "}
                  {kindOf(view.tournament).title}
                </span>
              </div>
              <ul className="mt-4 grid gap-x-6 gap-y-3 sm:grid-cols-2">
                {view.divisions.flatMap((d) =>
                  d.awards.map((award) => (
                    <li key={`${d.division.id}-${award.kind}`} className="flex items-center gap-3">
                      <span className="bg-gold-soft text-gold grid size-10 shrink-0 place-items-center rounded-xl">
                        <Trophy className="size-5" aria-hidden />
                      </span>
                      <span className="min-w-0">
                        <span className="block truncate text-sm font-bold">
                          {award.winners.map((w) => competitorLabel(w.competitor, club.playersById)).join(", ")}
                        </span>
                        <span className="text-muted flex items-center gap-1.5 text-xs">
                          {view.divisions.length > 1 && <DivisionDot color={d.division.color} className="size-2" />}
                          <span className="truncate">
                            {view.divisions.length > 1 ? `${d.division.name} · ` : ""}
                            {award.title}
                          </span>
                        </span>
                      </span>
                    </li>
                  )),
                )}
              </ul>
            </li>
          ))}
        </ol>
      </section>
    </div>
  );
}
