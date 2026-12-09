"use client";

import { cn } from "@/lib/format";
import type { MyNext, Person } from "@/lib/next-match";
import { NextMatchDetails } from "./next-match-details";
import { useMe } from "./use-me";

/**
 * «Ваш следующий матч»: посетитель один раз выбирает себя — и на главной и на странице турнира
 * сразу видно, где, когда и с кем он играет. Выбор хранится в браузере и общий для всех страниц.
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
          <NextMatchDetails info={info} who="you" />
        ) : (
          <p className="text-muted text-sm leading-relaxed">
            Выберите себя в списке: покажем, где и с кем вы играете, а ваши матчи подсветятся.
          </p>
        )}
      </div>
    </section>
  );
}
