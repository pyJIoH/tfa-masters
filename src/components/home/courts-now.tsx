import Link from "next/link";
import { ArrowRight, Check, Coffee } from "lucide-react";
import { cn } from "@/lib/format";
import type { DivisionNow, HomeMatch } from "@/lib/home";
import { DivisionDot, SectionTitle } from "../bits";
import { MatchLines } from "../match-lines";

/**
 * «Сейчас на кортах»: текущий раунд каждой категории — кто где играет и чем закончились
 * уже сыгранные матчи. До старта турнира тот же блок показывает стартовые пары.
 */
export function CourtsNow({
  title,
  divisions,
  href,
}: {
  title: string;
  divisions: DivisionNow[];
  href: string;
}) {
  const multi = divisions.length > 1;
  return (
    <section>
      <SectionTitle
        action={
          <Link href={href} className="text-brand inline-flex items-center gap-1 text-sm font-semibold">
            Всё расписание <ArrowRight className="size-3.5" aria-hidden />
          </Link>
        }
      >
        {title}
      </SectionTitle>
      <div className="card divide-line divide-y">
        {divisions.map((d) => (
          <div key={d.divisionId} className="p-4">
            {(multi || d.roundTitle) && (
              <h3 className="mb-3 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm font-bold">
                {multi && (
                  <>
                    <DivisionDot color={d.color} />
                    {d.name}
                  </>
                )}
                {multi && d.roundTitle && <span className="text-muted font-normal">·</span>}
                {d.roundTitle && <span className={cn(multi && "text-muted font-semibold")}>{d.roundTitle}</span>}
              </h3>
            )}
            {d.state === "playing" ? (
              <ul className="grid gap-2.5 sm:grid-cols-2">
                {d.matches.map((m) => (
                  <li key={m.id}>
                    <CourtCard match={m} href={d.href} />
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-muted text-sm">
                {d.state === "finished" ? "Все матчи категории сыграны." : "Расписания пока нет — его составят после жеребьёвки."}
              </p>
            )}
            {d.state === "playing" && d.byes.names.length > 0 && (
              <p className="text-muted mt-3 flex items-start gap-2 text-[13px]">
                <Coffee className="mt-0.5 size-3.5 shrink-0" aria-hidden />
                <span>
                  Пропускают:{" "}
                  {d.byes.names.map((name, i) => (
                    <span key={d.byes.ids[i]}>
                      {i > 0 && ", "}
                      <span data-pid={d.byes.ids[i]}>{name}</span>
                    </span>
                  ))}
                </span>
              </p>
            )}
          </div>
        ))}
      </div>
    </section>
  );
}

function CourtCard({ match, href }: { match: HomeMatch; href: string }) {
  return (
    <Link
      href={href}
      className={cn(
        "bg-surface-2/70 hover:border-brand/60 block rounded-2xl border p-3.5 transition",
        match.state === "playing" ? "border-brand/35" : "border-line",
      )}
    >
      <div className="mb-2 flex items-center justify-between gap-2">
        <span className="eyebrow truncate">{match.label}</span>
        <State match={match} />
      </div>
      <MatchLines a={match.a} b={match.b} sets={match.sets} winner={match.winner} />
    </Link>
  );
}

function State({ match }: { match: HomeMatch }) {
  if (match.state === "playing") {
    return (
      <span className="text-brand inline-flex shrink-0 items-center gap-1.5 text-[11px] font-bold">
        <span className="bg-brand animate-pulse-dot size-1.5 rounded-full" aria-hidden />
        играют
      </span>
    );
  }
  if (match.state === "queued") return <span className="text-muted shrink-0 text-[11px] font-semibold">следующие</span>;
  if (match.state === "done") {
    return (
      <span className="text-muted inline-flex shrink-0 items-center gap-1 text-[11px] font-semibold">
        {match.walkover ? (
          "неявка"
        ) : (
          <>
            <Check className="size-3" aria-hidden />
            сыгран
          </>
        )}
      </span>
    );
  }
  return null;
}
