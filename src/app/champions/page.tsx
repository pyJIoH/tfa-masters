import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { Trophy } from "lucide-react";
import { Avatar, EmptyState, PageHeader, PageSkeleton, SectionTitle } from "@/components/bits";
import { WinnersCard } from "@/components/winners-card";
import { count, fullName } from "@/lib/format";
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
            <li key={view.tournament.id}>
              <WinnersCard view={view} playersById={club.playersById} />
            </li>
          ))}
        </ol>
      </section>
    </div>
  );
}
