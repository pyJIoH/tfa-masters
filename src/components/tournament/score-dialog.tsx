"use client";

import { useState, useTransition } from "react";
import { Loader2, Minus, Plus } from "lucide-react";
import type { SetScore } from "@/db/schema";
import { cn } from "@/lib/format";
import { checkScore, MATCH_FORMATS, winningSetScores, type MatchFormat } from "@/lib/scoring";
import { cancelMatch, clearScore, saveScore, saveWalkover } from "@/server/actions/matches";
import type { ActionResult } from "@/server/result";
import { Dialog, ErrorNote } from "../dialog";
import type { BoardProps, MatchItem } from "./types";

const sideLabel = (names: string[]) => names.join(" / ");

function Stepper({ value, onChange, max, label }: { value: number; onChange: (v: number) => void; max: number; label: string }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <span className="min-w-0 flex-1 truncate text-sm font-semibold">{label}</span>
      <div className="flex items-center gap-1.5">
        <button
          type="button"
          className="btn btn-outline size-11 px-0"
          onClick={() => onChange(Math.max(0, value - 1))}
          disabled={value <= 0}
          aria-label={`Меньше геймов: ${label}`}
        >
          <Minus className="size-4" aria-hidden />
        </button>
        <span className="num w-9 text-center text-2xl font-semibold" aria-live="polite">
          {value}
        </span>
        <button
          type="button"
          className="btn btn-outline size-11 px-0"
          onClick={() => onChange(Math.min(max, value + 1))}
          disabled={value >= max}
          aria-label={`Больше геймов: ${label}`}
        >
          <Plus className="size-4" aria-hidden />
        </button>
      </div>
    </div>
  );
}

/** Один сет: быстрый выбор итогового счёта. */
function SingleSetPicker({
  match,
  format,
  americano,
  value,
  onChange,
}: {
  match: MatchItem;
  format: MatchFormat;
  americano: boolean;
  value: SetScore | null;
  onChange: (v: SetScore) => void;
}) {
  const options = winningSetScores(format);
  const isPreset = value !== null && options.some(([hi, lo]) => (value[0] === hi && value[1] === lo) || (value[1] === hi && value[0] === lo));
  const [custom, setCustom] = useState(value !== null && !isPreset);

  const row = (side: "A" | "B") => {
    const names = sideLabel(side === "A" ? match.a.names : match.b.names);
    return (
      <div>
        <p className="mb-2 text-sm">
          <span className="text-muted">Победили </span>
          <span className="font-bold">{names}</span>
        </p>
        <div className="grid grid-cols-4 gap-2">
          {options.map(([hi, lo]) => {
            const score: SetScore = side === "A" ? [hi, lo] : [lo, hi];
            const selected = !custom && value !== null && value[0] === score[0] && value[1] === score[1];
            return (
              <button
                key={`${hi}-${lo}`}
                type="button"
                aria-pressed={selected}
                onClick={() => {
                  setCustom(false);
                  onChange(score);
                }}
                className={cn(
                  "num min-h-12 rounded-xl border text-lg font-semibold transition active:scale-95",
                  selected ? "border-brand bg-brand text-brand-ink" : "border-line bg-surface hover:border-brand/50",
                )}
              >
                {hi}:{lo}
              </button>
            );
          })}
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-4">
      {row("A")}
      {row("B")}
      {americano &&
        (custom ? (
          <div className="border-line space-y-3 rounded-2xl border p-3.5">
            <p className="text-muted text-xs leading-relaxed">
              Недоигранный матч: укажите, сколько геймов успела выиграть каждая пара — они пойдут в очки.
            </p>
            <Stepper
              label={sideLabel(match.a.names)}
              value={value?.[0] ?? 0}
              max={format.games}
              onChange={(v) => onChange([v, value?.[1] ?? 0])}
            />
            <Stepper
              label={sideLabel(match.b.names)}
              value={value?.[1] ?? 0}
              max={format.games}
              onChange={(v) => onChange([value?.[0] ?? 0, v])}
            />
          </div>
        ) : (
          <button
            type="button"
            className="text-brand text-sm font-semibold"
            onClick={() => {
              setCustom(true);
              onChange(value ?? [0, 0]);
            }}
          >
            Матч не доиграли? Указать другой счёт
          </button>
        ))}
    </div>
  );
}

/** Матч из нескольких сетов: поля для каждого сета. */
function SetsEditor({
  match,
  format,
  value,
  onChange,
}: {
  match: MatchItem;
  format: MatchFormat;
  value: (number | null)[][];
  onChange: (v: (number | null)[][]) => void;
}) {
  const labels = ["1-й сет", "2-й сет", format.finalSet === "mtb" ? "Супер-тай-брейк" : "3-й сет"];
  const setCell = (i: number, j: number, raw: string) => {
    const next = value.map((row) => row.slice());
    const n = raw === "" ? null : Math.max(0, Math.min(99, Number(raw.replace(/\D/g, ""))));
    next[i][j] = Number.isNaN(n) ? null : n;
    onChange(next);
  };
  return (
    <div>
      <div className="text-muted mb-2 grid grid-cols-[1fr_4.5rem_4.5rem] items-end gap-2 text-xs font-semibold">
        <span />
        <span className="truncate text-center">{match.a.names[0]}</span>
        <span className="truncate text-center">{match.b.names[0]}</span>
      </div>
      <div className="space-y-2">
        {labels.map((label, i) => (
          <div key={label} className="grid grid-cols-[1fr_4.5rem_4.5rem] items-center gap-2">
            <span className="text-sm font-semibold">
              {label}
              {i === 2 && <span className="text-muted font-normal"> — если был</span>}
            </span>
            {[0, 1].map((j) => (
              <input
                key={j}
                inputMode="numeric"
                pattern="[0-9]*"
                className="field num px-0 text-center text-lg font-semibold"
                value={value[i][j] ?? ""}
                onChange={(e) => setCell(i, j, e.target.value)}
                aria-label={`${label}, ${sideLabel(j === 0 ? match.a.names : match.b.names)}`}
              />
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}

export function ScoreDialog({
  match,
  formatKey,
  americano,
  isAdmin,
  onClose,
  onSubstitute,
}: Pick<BoardProps, "formatKey" | "americano" | "isAdmin"> & {
  match: MatchItem;
  onClose: () => void;
  /** Открыть замену игрока (американо, только для организатора). */
  onSubstitute?: () => void;
}) {
  const format = MATCH_FORMATS[formatKey];
  const single = format.bestOf === 1;
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [one, setOne] = useState<SetScore | null>(single ? (match.sets?.[0] ?? null) : null);
  const [many, setMany] = useState<(number | null)[][]>(() =>
    [0, 1, 2].map((i) => [match.sets?.[i]?.[0] ?? null, match.sets?.[i]?.[1] ?? null]),
  );

  const hasResult = match.status === "completed" || match.status === "walkover";

  const run = (action: () => Promise<ActionResult<unknown>>) => {
    setError(null);
    startTransition(async () => {
      const result = await action();
      if (result.ok) onClose();
      else setError(result.error);
    });
  };

  const collect = (): SetScore[] | null => {
    if (single) return one ? [one] : null;
    const sets: SetScore[] = [];
    for (const [a, b] of many) {
      if (a === null && b === null) continue;
      if (a === null || b === null) return null;
      sets.push([a, b]);
    }
    return sets.length > 0 ? sets : null;
  };

  const save = () => {
    const sets = collect();
    if (!sets) {
      setError(single ? "Выберите счёт" : "Заполните счёт сетов полностью");
      return;
    }
    const check = checkScore(sets, format, americano);
    if (!check.ok) {
      setError(check.error);
      return;
    }
    run(() => saveScore(match.id, sets));
  };

  return (
    <Dialog
      open
      onClose={onClose}
      title="Счёт матча"
      description={
        <>
          {match.group ? `Группа ${match.group} · ` : ""}
          {match.bracket === "third" ? "Матч за 3-е место" : match.roundName}
          {match.court ? ` · корт ${match.court}` : ""} · {format.label.toLowerCase()}
        </>
      }
    >
      <div className="space-y-5">
        {single ? (
          <SingleSetPicker match={match} format={format} americano={americano} value={one} onChange={setOne} />
        ) : (
          <SetsEditor match={match} format={format} value={many} onChange={setMany} />
        )}

        <ErrorNote>{error}</ErrorNote>

        <button type="button" className="btn btn-primary w-full" disabled={pending} onClick={save}>
          {pending && <Loader2 className="size-4 animate-spin" aria-hidden />}
          Сохранить счёт
        </button>

        <div className="border-line flex flex-wrap gap-x-4 gap-y-2 border-t pt-4 text-sm">
          {!americano && !hasResult && (
            <>
              <button
                type="button"
                className="text-muted hover:text-ink font-semibold"
                disabled={pending}
                onClick={() => run(() => saveWalkover(match.id, "A"))}
              >
                Неявка: победа {sideLabel(match.a.names)}
              </button>
              <button
                type="button"
                className="text-muted hover:text-ink font-semibold"
                disabled={pending}
                onClick={() => run(() => saveWalkover(match.id, "B"))}
              >
                Неявка: победа {sideLabel(match.b.names)}
              </button>
            </>
          )}
          {hasResult && (
            <button
              type="button"
              className="text-danger font-semibold"
              disabled={pending}
              onClick={() => run(() => clearScore(match.id))}
            >
              Сбросить результат
            </button>
          )}
          {onSubstitute && !hasResult && (
            <button type="button" className="text-brand font-semibold" disabled={pending} onClick={onSubstitute}>
              Замена игрока
            </button>
          )}
          {isAdmin && !hasResult && match.bracket === null && (
            <button
              type="button"
              className="text-danger font-semibold"
              disabled={pending}
              onClick={() => run(() => cancelMatch(match.id))}
            >
              Убрать матч из расписания
            </button>
          )}
        </div>
      </div>
    </Dialog>
  );
}
