import Link from "next/link";
import { ArrowRight, CalendarDays, Clock, MapPin, Users } from "lucide-react";
import type { TournamentView } from "@/lib/club";
import { count, formatDateLong, relativeDay } from "@/lib/format";
import { CLUB_NAME, kindOf } from "@/lib/labels";
import { CourtArt, DivisionDot, StatusBadge } from "../bits";

/** Шапка главной: идущий или ближайший турнир — коротко и с главными кнопками. */
export function FeaturedHero({ view, today }: { view: TournamentView; today: string }) {
  const t = view.tournament;
  const live = t.status === "live";
  const progress = view.totalMatches > 0 ? Math.round((view.completedMatches / view.totalMatches) * 100) : 0;
  const href = `/tournaments/${t.id}`;
  return (
    <section className="court-lines relative overflow-hidden rounded-3xl p-5 text-white sm:p-8">
      <CourtArt />
      <div className="relative">
        <div className="flex flex-wrap items-center gap-2.5">
          {live ? (
            <StatusBadge status="live" />
          ) : (
            <span className="bg-ball text-ball-ink rounded-full px-2.5 py-1 text-xs font-bold">Ближайший турнир</span>
          )}
          {!live && <span className="text-sm font-semibold text-white/70">{relativeDay(t.date, today)}</span>}
        </div>
        <h1 className="font-display mt-4 text-3xl leading-[1.08] font-semibold tracking-tight sm:text-5xl">{t.name}</h1>
        <ul className="mt-4 flex flex-wrap gap-x-6 gap-y-1.5 text-sm text-white/85 sm:text-[15px]">
          <li className="flex items-center gap-2">
            <CalendarDays className="size-4 shrink-0 text-white/60" aria-hidden />
            <span className="first-letter:uppercase">{formatDateLong(t.date)}</span>
          </li>
          {t.startTime && (
            <li className="flex items-center gap-2">
              <Clock className="size-4 shrink-0 text-white/60" aria-hidden />
              Начало в {t.startTime}
              {t.gatherTime ? `, сбор в ${t.gatherTime}` : ""}
            </li>
          )}
          {t.location && (
            <li className="flex min-w-0 items-center gap-2">
              <MapPin className="size-4 shrink-0 text-white/60" aria-hidden />
              {t.location}
            </li>
          )}
        </ul>
        <div className="mt-4 flex flex-wrap gap-1.5">
          <span className="rounded-full bg-white/12 px-2.5 py-1 text-xs font-semibold">{kindOf(t).title}</span>
          {view.divisions.map((d) => (
            <span key={d.division.id} className="flex items-center gap-1.5 rounded-full bg-white/12 px-2.5 py-1 text-xs font-semibold">
              <DivisionDot color={d.division.color} className="size-2" />
              {d.division.name}
              {d.competitors.length > 0 && <span className="num text-white/60">{d.competitors.length}</span>}
            </span>
          ))}
        </div>

        {live && view.totalMatches > 0 && (
          <div className="mt-5 max-w-md">
            <div className="mb-1.5 flex justify-between text-xs font-semibold text-white/75">
              <span>
                Сыграно {view.completedMatches} из {count(view.totalMatches, "матча", "матчей", "матчей")}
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
        )}

        <div className="mt-6 flex flex-wrap items-center gap-2.5">
          <Link href={live ? `${href}?tab=schedule` : href} className="btn btn-ball px-5">
            {live ? "Расписание и счёт" : "Открыть турнир"}
            <ArrowRight className="size-4" aria-hidden />
          </Link>
          {live ? (
            <Link href={`${href}?tab=table`} className="btn bg-white/12 px-5 text-white hover:bg-white/20">
              Таблица
            </Link>
          ) : (
            view.participantCount > 0 && (
              <span className="inline-flex items-center gap-1.5 px-1 text-sm font-semibold text-white/75">
                <Users className="size-4" aria-hidden />
                {count(view.participantCount, "участник", "участника", "участников")}
              </span>
            )
          )}
        </div>
      </div>
    </section>
  );
}

/** Шапка, когда ни идущего, ни предстоящего турнира нет. */
export function WelcomeHero({ admin }: { admin: boolean }) {
  return (
    <section className="court-lines relative overflow-hidden rounded-3xl p-6 text-white sm:p-10">
      <CourtArt />
      <div className="relative max-w-xl">
        <p className="text-xs font-bold tracking-[0.16em] text-white/60 uppercase">{CLUB_NAME}</p>
        <h1 className="font-display mt-4 text-3xl leading-[1.08] font-semibold tracking-tight sm:text-5xl">
          Турниры клуба друзей тенниса
        </h1>
        <p className="mt-4 text-[15px] leading-relaxed text-white/80">
          Расписание, счёт прямо с корта, таблицы, победители и рейтинг — всё в одном месте.
        </p>
        <div className="mt-7 flex flex-wrap gap-3">
          {admin && (
            <Link href="/tournaments/new" className="btn btn-ball px-5">
              Создать турнир
              <ArrowRight className="size-4" aria-hidden />
            </Link>
          )}
          <Link href="/tournaments" className="btn bg-white/12 px-5 text-white hover:bg-white/20">
            Все турниры
          </Link>
        </div>
      </div>
    </section>
  );
}
