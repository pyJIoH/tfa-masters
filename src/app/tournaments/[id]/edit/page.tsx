import { Suspense } from "react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { BackLink, PageSkeleton } from "@/components/bits";
import { ActionButton } from "@/components/confirm-action";
import { OrganizerOnly } from "@/components/organizer-only";
import { TournamentForm } from "@/components/tournament-form";
import { draftFromView } from "@/lib/tournament-draft";
import { deleteTournament } from "@/server/actions/tournaments";
import { getClub } from "@/server/data";

export const metadata: Metadata = { title: "Изменить турнир" };

export default function EditTournamentPage({ params }: PageProps<"/tournaments/[id]/edit">) {
  return (
    <div className="mx-auto max-w-3xl">
      <Suspense fallback={<PageSkeleton rows={3} />}>
        <EditTournament params={params} />
      </Suspense>
    </div>
  );
}

async function EditTournament({ params }: Pick<PageProps<"/tournaments/[id]/edit">, "params">) {
  const { id } = await params;
  const club = await getClub();
  const view = club.tournamentsById.get(Number(id));
  if (!view) notFound();
  const t = view.tournament;

  return (
    <>
      <BackLink href={`/tournaments/${t.id}`}>{t.name}</BackLink>
      <h1 className="page-title mt-3 mb-6">Изменить турнир</h1>
      <OrganizerOnly next={`/tournaments/${t.id}/edit`}>
        <TournamentForm
          initial={draftFromView(view)}
          hasSchedule={view.divisions.some((d) => d.hasSchedule)}
          hasResults={view.completedMatches > 0}
        />
        <section className="card mt-6 space-y-3 p-5 sm:p-7">
          <h2 className="font-display text-base font-semibold">Удаление турнира</h2>
          <p className="text-muted text-sm leading-relaxed">
            Турнир удаляется целиком: состав, расписание и все результаты. Рейтинг игроков будет пересчитан без него.
          </p>
          <ActionButton
            action={deleteTournament.bind(null, t.id)}
            className="btn btn-danger"
            redirectTo="/tournaments"
            confirm={{
              title: "Удалить турнир?",
              text: `«${t.name}» будет удалён вместе с расписанием и результатами. Вернуть его не получится.`,
              button: "Удалить турнир",
              danger: true,
            }}
          >
            Удалить турнир
          </ActionButton>
        </section>
      </OrganizerOnly>
    </>
  );
}
