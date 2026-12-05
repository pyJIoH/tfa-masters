"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Check, Loader2, Plus, Trash2 } from "lucide-react";
import { DIVISION_COLORS, type MatchFormatKey, type TournamentFormat } from "@/db/schema";
import { cn, formatNtrp } from "@/lib/format";
import {
  AWARD_LABEL,
  DIVISION_COLOR_CLASS,
  DIVISION_COLOR_LABEL,
  hasBracket,
  NTRP_LEVELS,
  supportsGenderAwards,
  TOURNAMENT_KINDS,
} from "@/lib/labels";
import { MATCH_FORMATS } from "@/lib/scoring";
import { newDivisionDraft, type DivisionDraft, type TournamentDraft } from "@/lib/tournament-draft";
import { saveTournament, type TournamentInput } from "@/server/actions/tournaments";
import { ErrorNote } from "./dialog";

const DEFAULT_FORMAT: Record<TournamentFormat, MatchFormatKey> = {
  americano: "short4",
  round_robin: "set6",
  single_elimination: "bo3_mtb",
  groups_playoff: "set6",
};

// Ключи для категорий, добавленных в этой форме (только в браузере, по клику).
let addedCounter = 0;
const emptyDivision = (index: number): DivisionDraft => newDivisionDraft(index, `added-${++addedCounter}`);

function Toggle({
  checked,
  onChange,
  title,
  text,
  disabled,
}: {
  checked: boolean;
  onChange: (value: boolean) => void;
  title: string;
  text?: string;
  disabled?: boolean;
}) {
  return (
    <label className={cn("flex items-start gap-3", disabled && "opacity-50")}>
      <input
        type="checkbox"
        className="peer sr-only"
        checked={checked}
        disabled={disabled}
        onChange={(e) => onChange(e.target.checked)}
      />
      <span className="bg-line peer-checked:bg-brand peer-focus-visible:ring-brand/40 relative mt-0.5 h-6 w-10 shrink-0 rounded-full transition peer-focus-visible:ring-4 after:absolute after:top-0.5 after:left-0.5 after:size-5 after:rounded-full after:bg-white after:shadow after:transition peer-checked:after:translate-x-4" />
      <span>
        <span className="block text-sm font-semibold">{title}</span>
        {text && <span className="text-muted block text-xs leading-relaxed">{text}</span>}
      </span>
    </label>
  );
}

export function TournamentForm({
  initial,
  hasSchedule = false,
  hasResults = false,
}: {
  initial: TournamentDraft;
  /** Жеребьёвка уже проведена — тип турнира менять нельзя. */
  hasSchedule?: boolean;
  /** Есть результаты — формат матча менять нельзя. */
  hasResults?: boolean;
}) {
  const router = useRouter();
  const [draft, setDraft] = useState<TournamentDraft>(initial);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const kind = TOURNAMENT_KINDS.find((k) => k.key === draft.kind) ?? TOURNAMENT_KINDS[0];
  const set = <K extends keyof TournamentDraft>(key: K, value: TournamentDraft[K]) =>
    setDraft((d) => ({ ...d, [key]: value }));
  const setDivision = (key: string, patch: Partial<DivisionDraft>) =>
    setDraft((d) => ({ ...d, divisions: d.divisions.map((x) => (x.key === key ? { ...x, ...patch } : x)) }));

  const formats = Object.values(MATCH_FORMATS).filter((f) => kind.format !== "americano" || f.bestOf === 1);

  const chooseKind = (key: string) => {
    const next = TOURNAMENT_KINDS.find((k) => k.key === key)!;
    setDraft((d) => {
      const formatOk = next.format !== "americano" || MATCH_FORMATS[d.matchFormat].bestOf === 1;
      return {
        ...d,
        kind: key,
        matchFormat: d.id && formatOk ? d.matchFormat : DEFAULT_FORMAT[next.format],
        noAd: d.id ? d.noAd : next.format === "americano",
        awards: supportsGenderAwards(next) ? d.awards : "overall",
      };
    });
  };

  const applyTwoLevels = () =>
    setDraft((d) => ({
      ...d,
      divisions: [
        { ...emptyDivision(0), name: "2.5–3.0", color: "green", ntrpMin: 2.5, ntrpMax: 3.0, courts: "1, 2" },
        { ...emptyDivision(1), name: "3.5–4.0", color: "yellow", ntrpMin: 3.5, ntrpMax: 4.0, courts: "3, 4" },
      ],
    }));

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    setError(null);
    const payload: TournamentInput = {
      id: draft.id,
      name: draft.name,
      date: draft.date,
      startTime: draft.startTime || null,
      gatherTime: draft.gatherTime || null,
      location: draft.location,
      description: draft.description,
      kind: draft.kind,
      matchFormat: draft.matchFormat,
      noAd: draft.noAd,
      awards: draft.awards,
      thirdPlace: draft.thirdPlace,
      consolation: draft.consolation,
      openScoring: draft.openScoring,
      divisions: draft.divisions.map((d) => ({
        id: d.id,
        name: d.name,
        color: d.color,
        ntrpMin: d.ntrpMin,
        ntrpMax: d.ntrpMax,
        courts: d.courts
          .split(/[,;\n]/)
          .map((c) => c.trim())
          .filter(Boolean),
      })),
    };
    startTransition(async () => {
      const result = await saveTournament(payload);
      if (!result.ok) {
        setError(result.error);
        return;
      }
      router.push(`/tournaments/${result.data}`);
    });
  };

  const removedWithPlayers = initial.divisions.filter(
    (d) => d.participants > 0 && !draft.divisions.some((x) => x.key === d.key),
  );

  return (
    <form onSubmit={submit} className="space-y-6">
      <section className="card p-5 sm:p-7">
        <h2 className="font-display text-base font-semibold">Тип турнира</h2>
        {hasSchedule && (
          <p className="hint mt-1">Жеребьёвка уже проведена, поэтому тип изменить нельзя. Сначала сбросьте расписание.</p>
        )}
        <div className="mt-4 grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3" role="radiogroup" aria-label="Тип турнира">
          {TOURNAMENT_KINDS.map((k) => {
            const active = k.key === draft.kind;
            return (
              <button
                key={k.key}
                type="button"
                role="radio"
                aria-checked={active}
                disabled={hasSchedule && !active}
                onClick={() => chooseKind(k.key)}
                className={cn(
                  "relative rounded-2xl border p-4 text-left transition disabled:opacity-40",
                  active ? "border-brand bg-brand-soft/60 ring-brand/15 ring-4" : "border-line hover:border-brand/40",
                )}
              >
                {active && (
                  <span className="bg-brand text-brand-ink absolute top-3 right-3 grid size-5 place-items-center rounded-full">
                    <Check className="size-3.5" strokeWidth={3} aria-hidden />
                  </span>
                )}
                <span className="block pr-6 text-sm font-bold">{k.title}</span>
                <span className="text-muted mt-1 block text-xs leading-relaxed">{k.description}</span>
              </button>
            );
          })}
        </div>
      </section>

      <section className="card space-y-4 p-5 sm:p-7">
        <h2 className="font-display text-base font-semibold">Когда и где</h2>
        <div>
          <label className="label" htmlFor="t-name">
            Название
          </label>
          <input
            id="t-name"
            className="field"
            required
            maxLength={80}
            placeholder="Например, Декабрьский Кубок"
            value={draft.name}
            onChange={(e) => set("name", e.target.value)}
          />
        </div>
        <div className="grid gap-4 sm:grid-cols-3">
          <div>
            <label className="label" htmlFor="t-date">
              Дата
            </label>
            <input
              id="t-date"
              type="date"
              className="field"
              required
              value={draft.date}
              onChange={(e) => set("date", e.target.value)}
            />
          </div>
          <div>
            <label className="label" htmlFor="t-start">
              Начало
            </label>
            <input
              id="t-start"
              type="time"
              className="field"
              value={draft.startTime}
              onChange={(e) => set("startTime", e.target.value)}
            />
          </div>
          <div>
            <label className="label" htmlFor="t-gather">
              Сбор
            </label>
            <input
              id="t-gather"
              type="time"
              className="field"
              value={draft.gatherTime}
              onChange={(e) => set("gatherTime", e.target.value)}
            />
          </div>
        </div>
        <div>
          <label className="label" htmlFor="t-location">
            Место
          </label>
          <input
            id="t-location"
            className="field"
            maxLength={120}
            placeholder="Название кортов или адрес"
            value={draft.location}
            onChange={(e) => set("location", e.target.value)}
          />
        </div>
        <div>
          <label className="label" htmlFor="t-description">
            Описание
          </label>
          <textarea
            id="t-description"
            rows={4}
            className="field"
            maxLength={4000}
            placeholder="Что важно знать участникам: длительность, взнос, что взять с собой"
            value={draft.description}
            onChange={(e) => set("description", e.target.value)}
          />
        </div>
      </section>

      <section className="card space-y-5 p-5 sm:p-7">
        <h2 className="font-display text-base font-semibold">Правила</h2>
        <div>
          <label className="label" htmlFor="t-format">
            Формат матча
          </label>
          <select
            id="t-format"
            className="field"
            value={draft.matchFormat}
            disabled={hasResults}
            onChange={(e) => set("matchFormat", e.target.value as MatchFormatKey)}
          >
            {formats.map((f) => (
              <option key={f.key} value={f.key}>
                {f.label} ({f.hint})
              </option>
            ))}
          </select>
          {hasResults && <p className="hint">Уже есть результаты, поэтому формат матча изменить нельзя.</p>}
        </div>
        <Toggle
          checked={draft.noAd}
          onChange={(v) => set("noAd", v)}
          title="No-ad: решающее очко при 40:40"
          text="Без «больше-меньше» — матчи идут быстрее."
        />
        {supportsGenderAwards(kind) && (
          <div>
            <span className="label">Награждение</span>
            <div className="grid gap-2 sm:grid-cols-2">
              {(["overall", "by_gender"] as const).map((mode) => (
                <label
                  key={mode}
                  className={cn(
                    "flex items-center gap-3 rounded-xl border px-3.5 py-3 text-sm font-semibold transition",
                    draft.awards === mode ? "border-brand bg-brand-soft/60" : "border-line hover:border-brand/40",
                  )}
                >
                  <input
                    type="radio"
                    name="awards"
                    className="accent-brand size-4"
                    checked={draft.awards === mode}
                    onChange={() => set("awards", mode)}
                  />
                  {AWARD_LABEL[mode]}
                </label>
              ))}
            </div>
          </div>
        )}
        {hasBracket(kind.format) && (
          <Toggle
            checked={draft.thirdPlace}
            onChange={(v) => set("thirdPlace", v)}
            title="Матч за третье место"
            text="Проигравшие в полуфиналах играют между собой."
            disabled={hasSchedule}
          />
        )}
        {kind.format === "single_elimination" && (
          <Toggle
            checked={draft.consolation}
            onChange={(v) => set("consolation", v)}
            title="Утешительная сетка"
            text="Проигравшие в первом круге играют свою сетку — у каждого будет минимум два матча."
            disabled={hasSchedule}
          />
        )}
        <Toggle
          checked={draft.openScoring}
          onChange={(v) => set("openScoring", v)}
          title="Участники сами вносят счёт"
          text="Пока турнир идёт, счёт матча может внести любой, кто открыл сайт. Если выключить — только организатор."
        />
      </section>

      <section className="card p-5 sm:p-7">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="font-display text-base font-semibold">Категории</h2>
            <p className="hint mt-1 max-w-lg">
              У каждой категории свой состав, свои корты и своя таблица. Например, два уровня игры. Если деления нет —
              оставьте одну.
            </p>
          </div>
          {draft.divisions.every((d) => !d.id) && (
            <button type="button" className="btn btn-outline btn-sm" onClick={applyTwoLevels}>
              Шаблон: два уровня
            </button>
          )}
        </div>

        <ul className="mt-4 space-y-3">
          {draft.divisions.map((d) => (
            <li key={d.key} className="border-line bg-surface-2/60 rounded-2xl border p-4">
              <div className="flex items-start gap-3">
                <div className="grid flex-1 gap-3 sm:grid-cols-[1.4fr_1fr_1fr_1.2fr]">
                  <div>
                    <label className="label" htmlFor={`d-name-${d.key}`}>
                      Название
                    </label>
                    <input
                      id={`d-name-${d.key}`}
                      className="field"
                      required
                      maxLength={40}
                      value={d.name}
                      onChange={(e) => setDivision(d.key, { name: e.target.value })}
                    />
                  </div>
                  <div>
                    <label className="label" htmlFor={`d-min-${d.key}`}>
                      Уровень от
                    </label>
                    <select
                      id={`d-min-${d.key}`}
                      className="field"
                      value={d.ntrpMin ?? ""}
                      onChange={(e) => setDivision(d.key, { ntrpMin: e.target.value ? Number(e.target.value) : null })}
                    >
                      <option value="">любой</option>
                      {NTRP_LEVELS.map((l) => (
                        <option key={l} value={l}>
                          {formatNtrp(l)}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="label" htmlFor={`d-max-${d.key}`}>
                      до
                    </label>
                    <select
                      id={`d-max-${d.key}`}
                      className="field"
                      value={d.ntrpMax ?? ""}
                      onChange={(e) => setDivision(d.key, { ntrpMax: e.target.value ? Number(e.target.value) : null })}
                    >
                      <option value="">любой</option>
                      {NTRP_LEVELS.map((l) => (
                        <option key={l} value={l}>
                          {formatNtrp(l)}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="label" htmlFor={`d-courts-${d.key}`}>
                      Корты
                    </label>
                    <input
                      id={`d-courts-${d.key}`}
                      className="field"
                      required
                      placeholder="1, 2"
                      value={d.courts}
                      onChange={(e) => setDivision(d.key, { courts: e.target.value })}
                    />
                  </div>
                </div>
                <button
                  type="button"
                  className="text-muted hover:bg-danger-soft hover:text-danger mt-6 grid size-11 shrink-0 place-items-center rounded-xl transition disabled:opacity-30"
                  disabled={draft.divisions.length === 1}
                  onClick={() => setDraft((x) => ({ ...x, divisions: x.divisions.filter((y) => y.key !== d.key) }))}
                  aria-label={`Удалить категорию ${d.name}`}
                >
                  <Trash2 className="size-4" aria-hidden />
                </button>
              </div>
              <div className="mt-3 flex items-center gap-2" role="radiogroup" aria-label="Цвет метки">
                <span className="text-muted text-xs font-semibold">Цвет:</span>
                {DIVISION_COLORS.map((color) => (
                  <button
                    key={color}
                    type="button"
                    role="radio"
                    aria-checked={d.color === color}
                    aria-label={DIVISION_COLOR_LABEL[color]}
                    title={DIVISION_COLOR_LABEL[color]}
                    onClick={() => setDivision(d.key, { color })}
                    className={cn(
                      "size-6 rounded-full transition",
                      DIVISION_COLOR_CLASS[color].dot,
                      d.color === color ? "ring-ink ring-offset-surface-2 ring-2 ring-offset-2" : "opacity-45 hover:opacity-80",
                    )}
                  />
                ))}
              </div>
              <p className="hint">Корты — через запятую. Сколько кортов указано, столько матчей идёт одновременно.</p>
            </li>
          ))}
        </ul>

        {draft.divisions.length < 8 && (
          <button
            type="button"
            className="btn btn-outline btn-sm mt-3"
            onClick={() => setDraft((x) => ({ ...x, divisions: [...x.divisions, emptyDivision(x.divisions.length)] }))}
          >
            <Plus className="size-4" aria-hidden />
            Добавить категорию
          </button>
        )}

        {removedWithPlayers.length > 0 && (
          <p className="bg-danger-soft text-danger mt-4 rounded-xl px-3.5 py-2.5 text-sm font-medium">
            Вы удаляете категорию с участниками ({removedWithPlayers.map((d) => d.name).join(", ")}). После сохранения её
            состав, расписание и результаты пропадут.
          </p>
        )}
      </section>

      <ErrorNote>{error}</ErrorNote>

      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <Link href={draft.id ? `/tournaments/${draft.id}` : "/tournaments"} className="btn btn-ghost">
          Отмена
        </Link>
        <button type="submit" className="btn btn-primary sm:min-w-44" disabled={pending}>
          {pending && <Loader2 className="size-4 animate-spin" aria-hidden />}
          {draft.id ? "Сохранить" : "Создать турнир"}
        </button>
      </div>
    </form>
  );
}
