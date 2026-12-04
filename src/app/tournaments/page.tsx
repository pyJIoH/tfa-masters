import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { CalendarDays, Plus } from "lucide-react";
import { EmptyState, PageHeader, PageSkeleton, SectionTitle } from "@/components/bits";
import { TournamentCard } from "@/components/tournament-card";
import type { TournamentView } from "@/lib/club";
import { getAccess } from "@/server/auth";
import { getClub } from "@/server/data";

export const metadata: Metadata = { title: "Турниры" };

export default function TournamentsPage() {
  return (
    <Suspense fallback={<PageSkeleton rows={4} />}>
      <TournamentsContent />
    </Suspense>
  );
}

async function TournamentsContent() {
  const [club, access] = await Promise.all([getClub(), getAccess()]);
  const live = club.tournaments.filter((t) => t.tournament.status === "live");
  // Предстоящие — от ближайшего к дальнему.
  const upcoming = club.tournaments.filter((t) => t.tournament.status === "upcoming").reverse();
  const completed = club.tournaments.filter((t) => t.tournament.status === "completed");

  const createButton = access.admin ? (
    <Link href="/tournaments/new" className="btn btn-primary">
      <Plus className="size-4" aria-hidden />
      Создать турнир
    </Link>
  ) : null;

  const group = (title: string, list: TournamentView[]) =>
    list.length > 0 && (
      <section>
        <SectionTitle>{title}</SectionTitle>
        <div className="grid gap-3 lg:grid-cols-2">
          {list.map((view) => (
            <TournamentCard key={view.tournament.id} view={view} playersById={club.playersById} />
          ))}
        </div>
      </section>
    );

  return (
    <>
      <PageHeader title="Турниры" action={createButton} />
      {club.tournaments.length === 0 ? (
        <EmptyState
          icon={<CalendarDays className="size-6" aria-hidden />}
          title="Турниров пока нет"
          text="Создайте первый турнир: выберите тип, укажите место и время, соберите участников."
          action={createButton}
        />
      ) : (
        <div className="space-y-8">
          {group("Идёт сейчас", live)}
          {group("Скоро", upcoming)}
          {group("Прошедшие", completed)}
        </div>
      )}
    </>
  );
}
