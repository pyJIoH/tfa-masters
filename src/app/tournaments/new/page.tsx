import { Suspense } from "react";
import type { Metadata } from "next";
import { BackLink, PageSkeleton } from "@/components/bits";
import { OrganizerOnly } from "@/components/organizer-only";
import { TournamentForm } from "@/components/tournament-form";
import { newTournamentDraft } from "@/lib/tournament-draft";
import { today } from "@/server/now";

export const metadata: Metadata = { title: "Новый турнир" };

export default function NewTournamentPage() {
  return (
    <div className="mx-auto max-w-3xl">
      <BackLink href="/tournaments">Турниры</BackLink>
      <h1 className="page-title mt-3 mb-6">Новый турнир</h1>
      <Suspense fallback={<PageSkeleton rows={3} />}>
        <NewTournament />
      </Suspense>
    </div>
  );
}

async function NewTournament() {
  const date = await today();
  return (
    <OrganizerOnly next="/tournaments/new">
      <TournamentForm initial={newTournamentDraft(date)} />
    </OrganizerOnly>
  );
}
