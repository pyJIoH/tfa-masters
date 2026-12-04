import { Suspense } from "react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { BackLink, PageSkeleton } from "@/components/bits";
import { ActionButton } from "@/components/confirm-action";
import { OrganizerOnly } from "@/components/organizer-only";
import { PlayerForm } from "@/components/player-form";
import { fullName } from "@/lib/format";
import { deletePlayer, setPlayerArchived } from "@/server/actions/players";
import { getClub } from "@/server/data";

export const metadata: Metadata = { title: "Изменить игрока" };

export default function EditPlayerPage({ params }: PageProps<"/players/[id]/edit">) {
  return (
    <div className="mx-auto max-w-2xl">
      <Suspense fallback={<PageSkeleton rows={3} />}>
        <EditPlayer params={params} />
      </Suspense>
    </div>
  );
}

async function EditPlayer({ params }: Pick<PageProps<"/players/[id]/edit">, "params">) {
  const { id } = await params;
  const club = await getClub();
  const player = club.playersById.get(Number(id));
  if (!player) notFound();
  const hasHistory = club.tournaments.some((t) => t.playerIds.has(player.id));

  return (
    <>
      <BackLink href={`/players/${player.id}`}>{fullName(player)}</BackLink>
      <h1 className="page-title mt-3 mb-6">Изменить игрока</h1>
      <OrganizerOnly next={`/players/${player.id}/edit`}>
        <PlayerForm player={player} />

        <section className="card mt-6 space-y-3 p-5 sm:p-7">
          <h2 className="font-display text-base font-semibold">Архив и удаление</h2>
          <p className="text-muted text-sm leading-relaxed">
            {player.archived
              ? "Игрок в архиве: он не показывается в общем списке и в рейтинге, но его результаты сохранены."
              : "Если игрок больше не участвует в жизни клуба, отправьте его в архив — результаты прошлых турниров сохранятся."}
          </p>
          <div className="flex flex-wrap gap-2">
            <ActionButton
              action={setPlayerArchived.bind(null, player.id, !player.archived)}
              redirectTo={`/players/${player.id}`}
            >
              {player.archived ? "Вернуть из архива" : "Отправить в архив"}
            </ActionButton>
            {!hasHistory && (
              <ActionButton
                action={deletePlayer.bind(null, player.id)}
                className="btn btn-danger"
                redirectTo="/players"
                confirm={{
                  title: "Удалить игрока?",
                  text: `${fullName(player)} будет удалён без возможности восстановления.`,
                  button: "Удалить",
                  danger: true,
                }}
              >
                Удалить игрока
              </ActionButton>
            )}
          </div>
        </section>
      </OrganizerOnly>
    </>
  );
}
