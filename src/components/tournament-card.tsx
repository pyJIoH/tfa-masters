import Link from "next/link";
import { Clock, MapPin, Trophy, Users } from "lucide-react";
import type { Player } from "@/db/schema";
import { competitorLabel, type TournamentView } from "@/lib/club";
import { cn, count, dayOfMonth, monthShort, weekdayShort } from "@/lib/format";
import { kindOf } from "@/lib/labels";
import { DivisionDot, StatusBadge } from "./bits";

export function DateTile({ date, className }: { date: string; className?: string }) {
  return (
    <span
      className={cn(
        "bg-surface-2 border-line flex size-14 shrink-0 flex-col items-center justify-center rounded-2xl border leading-none",
        className,
      )}
    >
      <span className="num text-lg font-semibold">{dayOfMonth(date)}</span>
      <span className="text-muted mt-1 text-[10px] font-bold tracking-wide uppercase">{monthShort(date)}</span>
    </span>
  );
}

export function TournamentCard({ view, playersById }: { view: TournamentView; playersById: Map<number, Player> }) {
  const t = view.tournament;
  const winners =
    t.status === "completed"
      ? view.divisions.flatMap((d) => d.awards.flatMap((a) => a.winners.map((w) => competitorLabel(w.competitor, playersById, true))))
      : [];
  return (
    <Link
      href={`/tournaments/${t.id}`}
      className="card group hover:border-brand/40 flex min-w-0 gap-4 p-4 transition hover:-translate-y-0.5"
    >
      <DateTile date={t.date} />
      <div className="min-w-0 flex-1">
        <div className="flex items-start justify-between gap-3">
          <h3 className="group-hover:text-brand truncate text-base leading-snug font-bold transition">{t.name}</h3>
          <StatusBadge status={t.status} className="shrink-0" />
        </div>
        <p className="text-muted mt-1 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[13px]">
          <span className="inline-flex items-center gap-1">
            <Clock className="size-3.5" aria-hidden />
            {weekdayShort(t.date)}
            {t.startTime ? `, ${t.startTime}` : ""}
          </span>
          {t.location && (
            <span className="inline-flex min-w-0 items-center gap-1">
              <MapPin className="size-3.5 shrink-0" aria-hidden />
              <span className="truncate">{t.location}</span>
            </span>
          )}
        </p>
        <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
          <span className="chip">{kindOf(t).title}</span>
          {view.divisions.length > 1 &&
            view.divisions.map((d) => (
              <span key={d.division.id} className="chip">
                <DivisionDot color={d.division.color} className="size-2" />
                {d.division.name}
              </span>
            ))}
          <span className="chip">
            <Users className="size-3" aria-hidden />
            {view.participantCount > 0
              ? count(view.participantCount, "участник", "участника", "участников")
              : "состав собирается"}
          </span>
        </div>
        {t.status === "live" && view.totalMatches > 0 && (
          <div className="mt-3 flex items-center gap-2.5">
            <span className="bg-ink/10 h-1.5 flex-1 overflow-hidden rounded-full" aria-hidden>
              <span
                className="bg-brand block h-full rounded-full"
                style={{ width: `${Math.round((view.completedMatches / view.totalMatches) * 100)}%` }}
              />
            </span>
            <span className="text-muted shrink-0 text-xs font-semibold">
              сыграно {view.completedMatches} из {view.totalMatches}
            </span>
          </div>
        )}
        {winners.length > 0 && (
          <p className="text-gold mt-2.5 flex items-center gap-1.5 text-[13px] font-bold">
            <Trophy className="size-3.5 shrink-0" aria-hidden />
            <span className="truncate">{winners.join(", ")}</span>
          </p>
        )}
      </div>
    </Link>
  );
}
