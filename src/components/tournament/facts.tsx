import { CalendarDays, Clock, MapPin } from "lucide-react";
import type { Tournament } from "@/db/schema";
import { cn, count, formatDateLong } from "@/lib/format";

/** Дата, время и место турнира — строкой на тёмной шапке (главная и страница турнира). */
export function TournamentFacts({ tournament: t, className }: { tournament: Tournament; className?: string }) {
  return (
    <dl className={cn("flex flex-wrap gap-x-6 gap-y-1.5 text-sm text-white/85 sm:text-[15px]", className)}>
      <div className="flex items-center gap-2">
        <CalendarDays className="size-4 shrink-0 text-white/60" aria-hidden />
        <dt className="sr-only">Дата</dt>
        <dd className="first-letter:uppercase">{formatDateLong(t.date)}</dd>
      </div>
      {t.startTime && (
        <div className="flex items-center gap-2">
          <Clock className="size-4 shrink-0 text-white/60" aria-hidden />
          <dt className="sr-only">Время</dt>
          <dd>
            Начало в {t.startTime}
            {t.gatherTime ? `, сбор в ${t.gatherTime}` : ""}
          </dd>
        </div>
      )}
      {t.location && (
        <div className="flex min-w-0 items-center gap-2">
          <MapPin className="size-4 shrink-0 text-white/60" aria-hidden />
          <dt className="sr-only">Место</dt>
          <dd>{t.location}</dd>
        </div>
      )}
    </dl>
  );
}

/** Сколько матчей идущего турнира уже сыграно — подпись и полоска. */
export function MatchProgress({
  completed,
  total,
  className,
}: {
  completed: number;
  total: number;
  className?: string;
}) {
  if (total === 0) return null;
  const progress = Math.round((completed / total) * 100);
  return (
    <div className={className}>
      <div className="mb-1.5 flex justify-between text-xs font-semibold text-white/75">
        <span>
          Сыграно {completed} из {count(total, "матча", "матчей", "матчей")}
        </span>
        <span className="num">{progress}%</span>
      </div>
      <div
        className="h-1.5 overflow-hidden rounded-full bg-white/15"
        role="progressbar"
        aria-label="Сыграно матчей"
        aria-valuenow={progress}
        aria-valuemin={0}
        aria-valuemax={100}
      >
        <div className="bg-ball h-full rounded-full transition-all" style={{ width: `${progress}%` }} />
      </div>
    </div>
  );
}
