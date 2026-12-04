"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { Search, Trophy } from "lucide-react";
import type { Gender } from "@/db/schema";
import { cn, formatNtrp, formatSigned, percent, plural } from "@/lib/format";
import { Avatar, EmptyState, GenderIcon, LevelBadge } from "./bits";

export type PlayerCardData = {
  id: number;
  firstName: string;
  lastName: string;
  gender: Gender;
  ntrp: number;
  hand: "R" | "L" | null;
  photoVersion: number;
  archived: boolean;
  rating: number;
  ratingRank: number | null;
  lastChange: number | null;
  tournaments: number;
  matches: number;
  wins: number;
  titles: number;
};

type Sort = "name" | "rating" | "level";

export function PlayersBrowser({ players }: { players: PlayerCardData[] }) {
  const [query, setQuery] = useState("");
  const [gender, setGender] = useState<"all" | Gender>("all");
  const [level, setLevel] = useState<number | null>(null);
  const [sort, setSort] = useState<Sort>("name");
  const [showArchived, setShowArchived] = useState(false);

  const active = players.filter((p) => !p.archived);
  const archivedCount = players.length - active.length;
  const levels = useMemo(() => [...new Set(active.map((p) => p.ntrp))].sort((a, b) => a - b), [active]);

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return players
      .filter((p) => (showArchived ? p.archived : !p.archived))
      .filter((p) => gender === "all" || p.gender === gender)
      .filter((p) => level === null || p.ntrp === level)
      .filter((p) => q === "" || `${p.firstName} ${p.lastName}`.toLowerCase().includes(q))
      .sort((a, b) => {
        if (sort === "rating") return b.rating - a.rating;
        if (sort === "level") return b.ntrp - a.ntrp || a.lastName.localeCompare(b.lastName, "ru");
        return a.lastName.localeCompare(b.lastName, "ru") || a.firstName.localeCompare(b.firstName, "ru");
      });
  }, [players, query, gender, level, sort, showArchived]);

  const pill = (on: boolean) =>
    cn(
      "min-h-9 rounded-full px-3.5 text-[13px] font-semibold transition",
      on ? "bg-ink text-bg" : "bg-surface text-muted border-line hover:text-ink border",
    );

  return (
    <div>
      <div className="mb-5 space-y-3">
        <div className="flex flex-col gap-3 sm:flex-row">
          <label className="relative flex-1">
            <Search className="text-muted absolute top-1/2 left-3.5 size-4 -translate-y-1/2" aria-hidden />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Найти игрока"
              className="field pl-10"
              aria-label="Поиск по имени"
            />
          </label>
          <select
            value={sort}
            onChange={(e) => setSort(e.target.value as Sort)}
            className="field sm:w-52"
            aria-label="Сортировка"
          >
            <option value="name">По фамилии</option>
            <option value="rating">По рейтингу</option>
            <option value="level">По уровню</option>
          </select>
        </div>
        <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 sm:mx-0 sm:flex-wrap sm:px-0">
          <button type="button" className={pill(gender === "all")} onClick={() => setGender("all")}>
            Все
          </button>
          <button type="button" className={pill(gender === "M")} onClick={() => setGender("M")}>
            Мужчины
          </button>
          <button type="button" className={pill(gender === "F")} onClick={() => setGender("F")}>
            Женщины
          </button>
          {levels.length > 1 && <span className="bg-line mx-1 w-px shrink-0 self-stretch" aria-hidden />}
          {levels.length > 1 &&
            levels.map((l) => (
              <button
                key={l}
                type="button"
                className={cn(pill(level === l), "num")}
                onClick={() => setLevel(level === l ? null : l)}
                aria-pressed={level === l}
              >
                {formatNtrp(l)}
              </button>
            ))}
          {archivedCount > 0 && (
            <button type="button" className={pill(showArchived)} onClick={() => setShowArchived((v) => !v)}>
              Архив · {archivedCount}
            </button>
          )}
        </div>
      </div>

      {visible.length === 0 ? (
        <EmptyState title="Никого не нашлось" text="Попробуйте изменить поиск или фильтры." />
      ) : (
        <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {visible.map((p) => (
            <li key={p.id}>
              <PlayerCard player={p} />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function PlayerCard({ player: p }: { player: PlayerCardData }) {
  const played = p.matches > 0;
  return (
    <Link
      href={`/players/${p.id}`}
      className={cn(
        "card group hover:border-brand/40 block h-full p-4 transition hover:-translate-y-0.5",
        p.archived && "opacity-60",
      )}
    >
      <div className="flex items-center gap-3.5">
        <Avatar player={p} size="lg" />
        <div className="min-w-0 flex-1">
          <p className="group-hover:text-brand truncate text-[15px] leading-tight font-bold transition">
            {p.firstName} {p.lastName}
          </p>
          <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
            <LevelBadge ntrp={p.ntrp} />
            <GenderIcon gender={p.gender} />
            {p.hand === "L" && <span className="text-muted text-[11px] font-semibold">левша</span>}
            {p.titles > 0 && (
              <span className="bg-gold-soft text-gold inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[11px] font-bold">
                <Trophy className="size-3" aria-hidden />
                {p.titles}
              </span>
            )}
          </div>
        </div>
      </div>
      <dl className="border-line mt-4 grid grid-cols-3 gap-2 border-t pt-3.5 text-center">
        <div>
          <dd className="num text-base font-semibold">
            {p.rating}
            {played && p.lastChange !== null && p.lastChange !== 0 && (
              <span className={cn("ml-1 text-[10px]", p.lastChange > 0 ? "text-brand" : "text-danger")}>
                {formatSigned(p.lastChange)}
              </span>
            )}
          </dd>
          <dt className="text-muted mt-0.5 text-[11px]">{played ? "рейтинг" : "стартовый"}</dt>
        </div>
        <div>
          <dd className="num text-base font-semibold">{p.tournaments || "—"}</dd>
          <dt className="text-muted mt-0.5 text-[11px]">
            {plural(p.tournaments, "турнир", "турнира", "турниров")}
          </dt>
        </div>
        <div>
          <dd className="num text-base font-semibold">{percent(p.wins, p.matches)}</dd>
          <dt className="text-muted mt-0.5 text-[11px]">побед</dt>
        </div>
      </dl>
    </Link>
  );
}
