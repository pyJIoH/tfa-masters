import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { Medal, Trophy } from "lucide-react";
import { Avatar, EmptyState, GenderIcon, LevelBadge, PageHeader, PageSkeleton } from "@/components/bits";
import type { PlayerStats } from "@/lib/club";
import { cn, formatSigned, fullName, percent } from "@/lib/format";
import { RATING_K } from "@/lib/rating";
import { getClub } from "@/server/data";

export const metadata: Metadata = { title: "Рейтинг" };

const FILTERS = [
  { key: "all", label: "Все" },
  { key: "M", label: "Мужчины" },
  { key: "F", label: "Женщины" },
] as const;

export default function RatingPage({ searchParams }: PageProps<"/rating">) {
  return (
    <>
      <PageHeader title="Рейтинг" subtitle="Обновляется после каждого завершённого турнира" />
      <Suspense fallback={<PageSkeleton rows={6} />}>
        <RatingContent searchParams={searchParams} />
      </Suspense>
      <RatingExplainer />
    </>
  );
}

async function RatingContent({ searchParams }: Pick<PageProps<"/rating">, "searchParams">) {
  const [{ g }, club] = await Promise.all([searchParams, getClub()]);
  const filter = FILTERS.find((f) => f.key === g)?.key ?? "all";

  const everyone = club.players
    .filter((p) => !p.archived)
    .map((p) => ({ player: p, stats: club.stats.get(p.id) as PlayerStats }));
  const ranked = everyone
    .filter((x) => x.stats.ratingRank !== null)
    .filter((x) => filter === "all" || x.player.gender === filter)
    .sort((a, b) => b.stats.rating - a.stats.rating || b.stats.wins - a.stats.wins);
  const waiting = everyone
    .filter((x) => x.stats.ratingRank === null)
    .filter((x) => filter === "all" || x.player.gender === filter)
    .sort((a, b) => b.stats.rating - a.stats.rating);

  if (everyone.length === 0) {
    return (
      <EmptyState
        icon={<Medal className="size-6" aria-hidden />}
        title="Рейтинг пока пуст"
        text="Он появится, когда в клубе будут игроки и хотя бы один завершённый турнир."
      />
    );
  }

  const th = "px-2 py-2.5 text-right font-bold whitespace-nowrap first:pl-4 last:pr-4";
  const td = "px-2 py-3 text-right whitespace-nowrap first:pl-4 last:pr-4";
  const thLeft = th.replace("text-right", "text-left");
  const tdLeft = td.replace("text-right", "text-left");

  return (
    <div className="space-y-6">
      <nav className="flex gap-2" aria-label="Фильтр">
        {FILTERS.map((f) => (
          <Link
            key={f.key}
            href={f.key === "all" ? "/rating" : `/rating?g=${f.key}`}
            scroll={false}
            aria-current={filter === f.key ? "page" : undefined}
            className={cn(
              "flex min-h-9 items-center rounded-full px-3.5 text-[13px] font-semibold transition",
              filter === f.key ? "bg-ink text-bg" : "bg-surface text-muted border-line hover:text-ink border",
            )}
          >
            {f.label}
          </Link>
        ))}
      </nav>

      {ranked.length === 0 ? (
        <EmptyState
          icon={<Medal className="size-6" aria-hidden />}
          title="Ещё никто не сыграл"
          text="Места в рейтинге появятся после первого завершённого турнира. Пока у всех стартовый рейтинг по заявленному уровню."
        />
      ) : (
        <div className="card overflow-hidden">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-line text-muted border-b text-[11px] tracking-wide uppercase">
                <th scope="col" className={cn(thLeft, "w-10")}>
                  №
                </th>
                <th scope="col" className={cn(thLeft, "w-full")}>
                  Игрок
                </th>
                <th scope="col" className={cn(th, "hidden sm:table-cell")}>
                  Турниры
                </th>
                <th scope="col" className={cn(th, "hidden sm:table-cell")}>
                  Матчи
                </th>
                <th scope="col" className={th}>
                  Победы
                </th>
                <th scope="col" className={cn(th, "hidden md:table-cell")}>
                  Титулы
                </th>
                <th scope="col" className={th}>
                  Рейтинг
                </th>
              </tr>
            </thead>
            <tbody className="divide-line divide-y">
              {ranked.map(({ player: p, stats: s }, i) => (
                <tr key={p.id}>
                  <td className={tdLeft}>
                    <span
                      className={cn(
                        "num grid size-7 place-items-center rounded-lg text-[13px] font-semibold",
                        i === 0 ? "bg-gold text-white dark:text-black" : i < 3 ? "bg-gold-soft text-gold" : "text-muted",
                      )}
                    >
                      {i + 1}
                    </span>
                  </td>
                  <td className={cn(tdLeft, "w-full max-w-0")}>
                    <Link href={`/players/${p.id}`} className="group flex items-center gap-3">
                      <Avatar player={p} size="md" />
                      <span className="min-w-0">
                        <span className="group-hover:text-brand block truncate font-bold transition">{fullName(p)}</span>
                        <span className="mt-0.5 flex items-center gap-1.5">
                          <LevelBadge ntrp={p.ntrp} />
                          <GenderIcon gender={p.gender} />
                        </span>
                      </span>
                    </Link>
                  </td>
                  <td className={cn(td, "num text-muted hidden sm:table-cell")}>{s.tournaments}</td>
                  <td className={cn(td, "num text-muted hidden sm:table-cell")}>
                    {s.wins}–{s.losses}
                  </td>
                  <td className={cn(td, "num text-muted")}>{percent(s.wins, s.matches)}</td>
                  <td className={cn(td, "hidden md:table-cell")}>
                    {s.titles.length > 0 ? (
                      <span className="text-gold inline-flex items-center gap-1 font-bold">
                        <Trophy className="size-3.5" aria-hidden />
                        <span className="num">{s.titles.length}</span>
                      </span>
                    ) : (
                      <span className="text-muted">—</span>
                    )}
                  </td>
                  <td className={td}>
                    <span className="num block text-base font-semibold">{s.rating}</span>
                    {s.lastChange !== null && s.lastChange !== 0 && (
                      <span className={cn("num block text-[11px] font-semibold", s.lastChange > 0 ? "text-brand" : "text-danger")}>
                        {formatSigned(s.lastChange)}
                      </span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {waiting.length > 0 && (
        <section>
          <h2 className="font-display mb-1 text-base font-semibold">Ждут первого турнира</h2>
          <p className="text-muted mb-3 text-sm">Стартовый рейтинг — по заявленному уровню.</p>
          <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {waiting.map(({ player: p, stats: s }) => (
              <li key={p.id}>
                <Link href={`/players/${p.id}`} className="card hover:border-brand/40 flex items-center gap-3 p-3 transition">
                  <Avatar player={p} size="sm" />
                  <span className="min-w-0 flex-1 truncate text-sm font-semibold">{fullName(p)}</span>
                  <LevelBadge ntrp={p.ntrp} />
                  <span className="num text-muted text-sm font-semibold">{s.rating}</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

function RatingExplainer() {
  return (
    <details className="card group mt-8">
      <summary className="flex min-h-12 items-center px-4 text-sm font-bold select-none">Как считается рейтинг</summary>
      <div className="border-line text-muted space-y-2.5 border-t p-4 text-sm leading-relaxed">
        <p>
          Это рейтинг Эло — как в шахматах, только для тенниса. У каждого игрока есть число: чем оно больше, тем
          сильнее игрок.
        </p>
        <ul className="list-disc space-y-1.5 pl-5">
          <li>
            Стартовое значение зависит от заявленного уровня: 2.5 — это 1000, 3.0 — 1100, 3.5 — 1200, 4.0 — 1300.
          </li>
          <li>
            После каждого матча рейтинг меняется. Победа над сильным соперником приносит много, над слабым — мало.
            Поражение от сильного почти ничего не отнимает.
          </li>
          <li>
            Учитывается и счёт: половину результата даёт сама победа, половину — доля выигранных геймов. Победа 4:0
            ценнее победы 4:3.
          </li>
          <li>В паре сила команды — средний рейтинг партнёров, и оба получают одинаковое изменение.</li>
          <li>
            За один матч рейтинг меняется не больше чем на {RATING_K} пунктов. В зачёт идут только завершённые турниры.
          </li>
        </ul>
      </div>
    </details>
  );
}
