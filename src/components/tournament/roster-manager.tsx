"use client";

import { useMemo, useState, useTransition } from "react";
import Link from "next/link";
import { Loader2, Plus, RotateCcw, Search, UserMinus, UserPlus, X } from "lucide-react";
import type { Gender } from "@/db/schema";
import { cn, count, formatNtrp } from "@/lib/format";
import { NTRP_LEVELS } from "@/lib/labels";
import { quickCreatePlayer } from "@/server/actions/players";
import {
  addPairToDivision,
  addPlayersToDivision,
  removeEntry,
  setEntryWithdrawn,
} from "@/server/actions/tournaments";
import type { ActionResult } from "@/server/result";
import { Avatar, EmptyState, GenderIcon, LevelBadge } from "../bits";
import { Dialog, ErrorNote } from "../dialog";

export type RosterPerson = {
  id: number;
  firstName: string;
  lastName: string;
  gender: Gender;
  ntrp: number;
  photoVersion: number;
  /** Подходит ли по уровню к категории. */
  fits: boolean;
};

export type RosterEntry = {
  entryId: number;
  people: RosterPerson[];
  withdrawn: boolean;
  /** Есть сыгранные матчи — удалить нельзя, можно только снять. */
  hasResults: boolean;
};

type Props = {
  divisionId: number;
  divisionName: string;
  levelNote: string | null;
  /** Участник — отдельный игрок (американо, одиночка) или пара. */
  individual: boolean;
  entries: RosterEntry[];
  /** Игроки клуба, которые ещё не участвуют в турнире. */
  candidates: RosterPerson[];
  canManage: boolean;
  /** Состав заморожен: расписание составлено (круговой, плей-офф). */
  frozen: boolean;
  /** Американо с готовым расписанием: изменения пересоберут несыгранные раунды. */
  willReshuffle: boolean;
};

const name = (p: RosterPerson) => `${p.firstName} ${p.lastName}`.trim();
const byName = (a: RosterPerson, b: RosterPerson) =>
  a.lastName.localeCompare(b.lastName, "ru") || a.firstName.localeCompare(b.firstName, "ru");

export function RosterManager(props: Props) {
  const { entries, canManage, frozen, individual } = props;
  const [adding, setAdding] = useState(false);
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  const run = (action: () => Promise<ActionResult<unknown>>) => {
    setError(null);
    startTransition(async () => {
      const result = await action();
      if (!result.ok) setError(result.error);
    });
  };

  const active = entries.filter((e) => !e.withdrawn).length;
  const misfits = entries.flatMap((e) => e.people).filter((p) => !p.fits);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-muted text-sm">
          {entries.length === 0
            ? "Пока никого"
            : individual
              ? count(active, "участник", "участника", "участников")
              : count(active, "пара", "пары", "пар")}
          {props.levelNote && ` · уровень ${props.levelNote}`}
        </p>
        {canManage && !frozen && (
          <button type="button" className="btn btn-primary btn-sm" onClick={() => setAdding(true)}>
            <UserPlus className="size-4" aria-hidden />
            {individual ? "Добавить игроков" : "Добавить пару"}
          </button>
        )}
      </div>

      {canManage && frozen && (
        <p className="bg-surface border-line text-muted rounded-xl border px-3.5 py-2.5 text-[13px] leading-relaxed">
          Расписание уже составлено, поэтому состав закрыт. Чтобы добавить или убрать участников, сбросьте расписание
          на вкладке «Расписание». Отметить, что участник снялся, можно в любой момент.
        </p>
      )}
      {canManage && props.willReshuffle && (
        <p className="bg-surface border-line text-muted rounded-xl border px-3.5 py-2.5 text-[13px] leading-relaxed">
          Расписание уже составлено. Если изменить состав, несыгранные раунды пересоберутся автоматически — сыгранные
          останутся как есть.
        </p>
      )}
      {canManage && misfits.length > 0 && (
        <p className="text-muted text-[13px]">
          Уровень не совпадает с категорией: {misfits.map(name).join(", ")}. Это не ошибка — просто на всякий случай.
        </p>
      )}
      <ErrorNote>{error}</ErrorNote>

      {entries.length === 0 ? (
        <EmptyState
          title="Состав ещё не собран"
          text={
            canManage
              ? "Добавьте участников из списка игроков клуба. Нового человека можно завести прямо здесь."
              : "Организатор скоро добавит участников."
          }
        />
      ) : (
        <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {[...entries]
            .sort((a, b) => Number(a.withdrawn) - Number(b.withdrawn) || byName(a.people[0], b.people[0]))
            .map((entry) => (
              <li
                key={entry.entryId}
                className={cn("card flex items-center gap-3 p-3", entry.withdrawn && "opacity-60")}
              >
                <span className="flex shrink-0 -space-x-2">
                  {entry.people.map((p) => (
                    <Avatar key={p.id} player={p} size="md" className="ring-surface ring-2" />
                  ))}
                </span>
                <span className="min-w-0 flex-1">
                  {entry.people.map((p) => (
                    <span key={p.id} className="flex items-center gap-1.5">
                      <Link href={`/players/${p.id}`} className="hover:text-brand truncate text-sm font-bold transition">
                        {name(p)}
                      </Link>
                      <LevelBadge ntrp={p.ntrp} className="shrink-0" />
                      <GenderIcon gender={p.gender} className="shrink-0" />
                    </span>
                  ))}
                  {entry.withdrawn && <span className="text-muted text-xs font-semibold">снялся с турнира</span>}
                </span>
                {canManage && (
                  <span className="flex shrink-0">
                    {entry.withdrawn ? (
                      <button
                        type="button"
                        className="text-muted hover:bg-ink/5 hover:text-ink grid size-9 place-items-center rounded-lg"
                        disabled={pending}
                        onClick={() => run(() => setEntryWithdrawn(entry.entryId, false))}
                        title="Вернуть в турнир"
                        aria-label={`Вернуть в турнир: ${entry.people.map(name).join(", ")}`}
                      >
                        <RotateCcw className="size-4" aria-hidden />
                      </button>
                    ) : entry.hasResults || frozen ? (
                      <button
                        type="button"
                        className="text-muted hover:bg-ink/5 hover:text-ink grid size-9 place-items-center rounded-lg"
                        disabled={pending}
                        onClick={() => run(() => setEntryWithdrawn(entry.entryId, true))}
                        title="Снялся с турнира"
                        aria-label={`Отметить, что снялся: ${entry.people.map(name).join(", ")}`}
                      >
                        <UserMinus className="size-4" aria-hidden />
                      </button>
                    ) : (
                      <button
                        type="button"
                        className="text-muted hover:bg-danger-soft hover:text-danger grid size-9 place-items-center rounded-lg"
                        disabled={pending}
                        onClick={() => run(() => removeEntry(entry.entryId))}
                        title="Убрать из состава"
                        aria-label={`Убрать из состава: ${entry.people.map(name).join(", ")}`}
                      >
                        <X className="size-4" aria-hidden />
                      </button>
                    )}
                  </span>
                )}
              </li>
            ))}
        </ul>
      )}

      {adding &&
        (individual ? (
          <AddPlayersDialog {...props} onClose={() => setAdding(false)} />
        ) : (
          <AddPairDialog {...props} onClose={() => setAdding(false)} />
        ))}
    </div>
  );
}

function QuickPlayerForm({ onCreated }: { onCreated: (id: number) => void }) {
  const [open, setOpen] = useState(false);
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [gender, setGender] = useState<Gender | "">("");
  const [ntrp, setNtrp] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  if (!open) {
    return (
      <button type="button" className="text-brand inline-flex items-center gap-1.5 text-sm font-semibold" onClick={() => setOpen(true)}>
        <Plus className="size-4" aria-hidden />
        Игрока нет в списке — добавить нового
      </button>
    );
  }

  const create = () => {
    setError(null);
    if (!firstName.trim() || !gender || !ntrp) {
      setError("Укажите имя, пол и уровень");
      return;
    }
    startTransition(async () => {
      const result = await quickCreatePlayer({ firstName, lastName, gender, ntrp: Number(ntrp) });
      if (!result.ok) {
        setError(result.error);
        return;
      }
      onCreated(result.data);
      setFirstName("");
      setLastName("");
      setGender("");
      setNtrp("");
      setOpen(false);
    });
  };

  return (
    <div className="border-line bg-surface-2/70 space-y-3 rounded-2xl border p-3.5">
      <p className="text-sm font-bold">Новый игрок</p>
      <div className="grid grid-cols-2 gap-2">
        <input className="field" placeholder="Имя" value={firstName} onChange={(e) => setFirstName(e.target.value)} aria-label="Имя" />
        <input className="field" placeholder="Фамилия" value={lastName} onChange={(e) => setLastName(e.target.value)} aria-label="Фамилия" />
        <select className="field" value={gender} onChange={(e) => setGender(e.target.value as Gender | "")} aria-label="Пол">
          <option value="">Пол</option>
          <option value="M">Мужчина</option>
          <option value="F">Женщина</option>
        </select>
        <select className="field" value={ntrp} onChange={(e) => setNtrp(e.target.value)} aria-label="Уровень">
          <option value="">Уровень</option>
          {NTRP_LEVELS.map((l) => (
            <option key={l} value={l}>
              {formatNtrp(l)}
            </option>
          ))}
        </select>
      </div>
      <ErrorNote>{error}</ErrorNote>
      <div className="flex justify-end gap-2">
        <button type="button" className="btn btn-ghost btn-sm" onClick={() => setOpen(false)}>
          Отмена
        </button>
        <button type="button" className="btn btn-outline btn-sm" disabled={pending} onClick={create}>
          {pending && <Loader2 className="size-4 animate-spin" aria-hidden />}
          Создать и выбрать
        </button>
      </div>
    </div>
  );
}

function AddPlayersDialog({ divisionId, divisionName, candidates, levelNote, onClose }: Props & { onClose: () => void }) {
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const { fits, others } = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = candidates.filter((p) => q === "" || name(p).toLowerCase().includes(q)).sort(byName);
    return { fits: list.filter((p) => p.fits), others: list.filter((p) => !p.fits) };
  }, [candidates, query]);

  const toggle = (id: number) =>
    setSelected((old) => {
      const next = new Set(old);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  // Выбранными считаем только тех, кто ещё доступен (на случай обновления списка).
  const chosen = candidates.filter((p) => selected.has(p.id)).map((p) => p.id);

  const submit = () => {
    setError(null);
    startTransition(async () => {
      const result = await addPlayersToDivision(divisionId, chosen);
      if (result.ok) onClose();
      else setError(result.error);
    });
  };

  const group = (title: string, list: RosterPerson[]) =>
    list.length > 0 && (
      <div>
        <p className="eyebrow mb-1.5 flex items-center justify-between">
          {title}
          <button
            type="button"
            className="text-brand tracking-normal normal-case"
            onClick={() =>
              setSelected((old) => {
                const next = new Set(old);
                const allIn = list.every((p) => next.has(p.id));
                for (const p of list) {
                  if (allIn) next.delete(p.id);
                  else next.add(p.id);
                }
                return next;
              })
            }
          >
            {list.every((p) => selected.has(p.id)) ? "снять все" : "выбрать всех"}
          </button>
        </p>
        <ul className="space-y-1">
          {list.map((p) => {
            const on = selected.has(p.id);
            return (
              <li key={p.id}>
                <label
                  className={cn(
                    "flex min-h-12 items-center gap-3 rounded-xl border px-3 py-1.5 transition",
                    on ? "border-brand bg-brand-soft/60" : "hover:bg-ink/[0.03] border-transparent",
                  )}
                >
                  <input type="checkbox" className="accent-brand size-4.5" checked={on} onChange={() => toggle(p.id)} />
                  <Avatar player={p} size="sm" />
                  <span className="min-w-0 flex-1 truncate text-sm font-semibold">{name(p)}</span>
                  <LevelBadge ntrp={p.ntrp} />
                  <GenderIcon gender={p.gender} />
                </label>
              </li>
            );
          })}
        </ul>
      </div>
    );

  return (
    <Dialog
      open
      onClose={onClose}
      title="Добавить игроков"
      description={`Категория «${divisionName}»`}
      wide
      footer={
        <>
          <button type="button" className="btn btn-ghost" onClick={onClose}>
            Отмена
          </button>
          <button type="button" className="btn btn-primary sm:min-w-44" disabled={pending || chosen.length === 0} onClick={submit}>
            {pending && <Loader2 className="size-4 animate-spin" aria-hidden />}
            {chosen.length === 0 ? "Выберите игроков" : `Добавить: ${chosen.length}`}
          </button>
        </>
      }
    >
      <div className="space-y-4">
        {candidates.length > 6 && (
          <label className="relative block">
            <Search className="text-muted absolute top-1/2 left-3.5 size-4 -translate-y-1/2" aria-hidden />
            <input
              type="search"
              className="field pl-10"
              placeholder="Найти игрока"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              aria-label="Поиск по имени"
            />
          </label>
        )}

        {candidates.length === 0 ? (
          <p className="text-muted text-sm">
            Все игроки клуба уже участвуют в этом турнире. Можно добавить нового игрока ниже.
          </p>
        ) : (
          <div className="space-y-4">
            {group(levelNote ? `Подходят по уровню (${levelNote})` : "Игроки клуба", fits)}
            {group("Другой уровень", others)}
            {fits.length + others.length === 0 && <p className="text-muted text-sm">Никого не нашлось.</p>}
          </div>
        )}

        <QuickPlayerForm onCreated={(id) => setSelected((old) => new Set(old).add(id))} />

        <ErrorNote>{error}</ErrorNote>
      </div>
    </Dialog>
  );
}

function AddPairDialog({ divisionId, divisionName, candidates, onClose }: Props & { onClose: () => void }) {
  const [first, setFirst] = useState("");
  const [second, setSecond] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const sorted = [...candidates].sort(byName);

  const submit = (keepOpen: boolean) => {
    setError(null);
    if (!first || !second) {
      setError("Выберите обоих игроков пары");
      return;
    }
    startTransition(async () => {
      const result = await addPairToDivision(divisionId, Number(first), Number(second));
      if (!result.ok) {
        setError(result.error);
        return;
      }
      setFirst("");
      setSecond("");
      if (!keepOpen) onClose();
    });
  };

  const select = (value: string, onChange: (v: string) => void, other: string, label: string) => (
    <div>
      <label className="label">{label}</label>
      <select className="field" value={value} onChange={(e) => onChange(e.target.value)} aria-label={label}>
        <option value="">Выберите игрока</option>
        {sorted
          .filter((p) => String(p.id) !== other)
          .map((p) => (
            <option key={p.id} value={p.id}>
              {name(p)} · {formatNtrp(p.ntrp)}
            </option>
          ))}
      </select>
    </div>
  );

  return (
    <Dialog open onClose={onClose} title="Добавить пару" description={`Категория «${divisionName}»`}>
      <div className="space-y-4">
        {select(first, setFirst, second, "Первый игрок")}
        {select(second, setSecond, first, "Второй игрок")}
        <QuickPlayerForm onCreated={(id) => (first ? setSecond(String(id)) : setFirst(String(id)))} />
        <ErrorNote>{error}</ErrorNote>
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <button type="button" className="btn btn-outline" disabled={pending} onClick={() => submit(true)}>
            Добавить и ещё одну
          </button>
          <button type="button" className="btn btn-primary" disabled={pending} onClick={() => submit(false)}>
            {pending && <Loader2 className="size-4 animate-spin" aria-hidden />}
            Добавить пару
          </button>
        </div>
      </div>
    </Dialog>
  );
}
