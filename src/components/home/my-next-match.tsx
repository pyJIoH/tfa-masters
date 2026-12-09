"use client";

import Link from "next/link";
import { ArrowRight, Coffee } from "lucide-react";
import { cn } from "@/lib/format";
import type { MyNext, Person } from "@/lib/home";
import { DivisionDot } from "../bits";
import { useMe } from "../use-me";
import { MatchLines } from "./match-lines";

/**
 * «Ваш следующий матч»: посетитель один раз выбирает себя (выбор общий с «Мои матчи»
 * на странице турнира), и главная сразу показывает, где, когда и с кем он играет.
 */
export function MyNextMatch({
  title,
  people,
  next,
}: {
  title: string;
  people: Person[];
  next: Record<number, MyNext>;
}) {
  const [me, setMe] = useMe();
  const info = me == null ? undefined : next[me];
  const groups = [...new Set(people.map((p) => p.group))];

  const select = (
    <select
      aria-label="Кто вы"
      className="field min-h-9 w-auto max-w-full min-w-0 py-0 text-sm sm:max-w-56"
      value={info ? String(me) : ""}
      disabled={me === undefined}
      onChange={(e) => setMe(e.target.value ? Number(e.target.value) : null)}
    >
      <option value="">выберите себя</option>
      {groups.map((group) =>
        group === null ? (
          people.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))
        ) : (
          <optgroup key={group} label={group}>
            {people
              .filter((p) => p.group === group)
              .map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
          </optgroup>
        ),
      )}
    </select>
  );

  return (
    <section
      className={cn("card p-4 sm:p-5", info?.match?.now && "border-brand/50 ring-brand/10 ring-4")}
      aria-label={title}
    >
      <header className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
        <h2 className="font-display text-base font-semibold">{title}</h2>
        {select}
      </header>
      <div className="mt-3">
        {me === undefined ? (
          <div className="skeleton h-[4.5rem]" />
        ) : info ? (
          <Details info={info} />
        ) : (
          <p className="text-muted text-sm leading-relaxed">
            Выберите себя в списке: покажем, где и с кем вы играете, а ваши матчи подсветятся.
          </p>
        )}
      </div>
    </section>
  );
}

function Details({ info }: { info: MyNext }) {
  const m = info.match;
  return (
    <div className="space-y-3">
      {info.resting && (
        <p className="flex items-center gap-2 text-sm font-semibold">
          <Coffee className="text-muted size-4 shrink-0" aria-hidden />
          {info.resting}: вы пропускаете — можно отдохнуть.
        </p>
      )}
      {m ? (
        <div className="bg-surface-2/70 border-line rounded-2xl border p-3.5">
          <div className="mb-2.5 flex flex-wrap items-center gap-x-2.5 gap-y-1.5">
            <span className={cn("chip", m.now ? "bg-ball text-ball-ink" : "bg-brand-soft text-brand")}>
              {m.now && <span className="bg-ball-ink animate-pulse-dot size-1.5 rounded-full" aria-hidden />}
              {m.when}
            </span>
            <span className="text-sm font-bold">{m.title}</span>
            {info.division && (
              <span className="text-muted flex items-center gap-1.5 text-xs font-semibold">
                <DivisionDot color={info.division.color} className="size-2" />
                {info.division.name}
              </span>
            )}
          </div>
          <MatchLines a={m.mine} b={m.rivals} placeholder="соперник ещё определяется" />
        </div>
      ) : (
        <p className="text-sm leading-relaxed">
          {info.scheduled
            ? "Все ваши матчи сыграны."
            : "Вы в составе. Расписание появится после жеребьёвки."}
        </p>
      )}
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1.5 text-sm">
        {info.standing ? <span className="text-muted font-semibold">В таблице: {info.standing}</span> : <span />}
        <Link href={info.href} className="text-brand inline-flex items-center gap-1 font-semibold">
          Расписание
          <ArrowRight className="size-3.5" aria-hidden />
        </Link>
      </div>
    </div>
  );
}
