import { Suspense } from "react";
import type { Metadata } from "next";
import { BackLink, PageSkeleton } from "@/components/bits";
import { OrganizerOnly } from "@/components/organizer-only";
import { PlayerForm } from "@/components/player-form";

export const metadata: Metadata = { title: "Новый игрок" };

export default function NewPlayerPage() {
  return (
    <div className="mx-auto max-w-2xl">
      <BackLink href="/players">Игроки</BackLink>
      <h1 className="page-title mt-3 mb-6">Новый игрок</h1>
      <Suspense fallback={<PageSkeleton rows={3} />}>
        <OrganizerOnly next="/players/new">
          <PlayerForm />
        </OrganizerOnly>
      </Suspense>
    </div>
  );
}
