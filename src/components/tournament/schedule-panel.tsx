"use client";

import { useState, useTransition } from "react";
import { Check, Dices, Loader2, Minus, Plus, Shuffle } from "lucide-react";
import type { TournamentFormat } from "@/db/schema";
import { americanoPlan, matchesPerPlayer } from "@/lib/americano";
import { cn, count } from "@/lib/format";
import { ADVANCE_OPTIONS, groupCountOptions, groupsPlan, qualifierLabel, recommendedGroups } from "@/lib/groups";
import { generateSchedule, resetSchedule, type ScheduleOptions } from "@/server/actions/tournaments";
import type { ActionResult } from "@/server/result";
import { ActionButton } from "../confirm-action";
import { Dialog, ErrorNote } from "../dialog";

type Props = {
  divisionId: number;
  format: TournamentFormat;
  /** Участников в строю (без снявшихся). */
  activeCount: number;
  courtCount: number;
  hasSchedule: boolean;
  /** Последний раунд с результатами. */
  lockedRound: number;
  plannedRounds: number | null;
  completedMatches: number;
  /** Группы + плей-офф: как категория разбита сейчас (если жеребьёвка уже была). */
  groupCount?: number | null;
  advance?: number | null;
  /** В плей-офф будет матч за третье место. */
  thirdPlace?: boolean;
};

/** Примерное время раунда короткого сета, минут. */
const ROUND_MINUTES = 20;

function duration(rounds: number): string {
  const total = rounds * ROUND_MINUTES;
  const h = Math.floor(total / 60);
  const m = total % 60;
  return h > 0 ? `${h} ч${m ? ` ${m} мин` : ""}` : `${m} мин`;
}

export function SchedulePanel(props: Props) {
  const { divisionId, format, activeCount, hasSchedule, completedMatches } = props;
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const [confirmReset, setConfirmReset] = useState<ScheduleOptions | null>(null);

  const run = (options: ScheduleOptions) => {
    setError(null);
    setDone(false);
    startTransition(async () => {
      const result: ActionResult<unknown> = await generateSchedule(divisionId, options);
      if (result.ok) setDone(true);
      else setError(result.error);
      setConfirmReset(null);
    });
  };

  const resetButton = hasSchedule && (
    <ActionButton
      action={resetSchedule.bind(null, divisionId)}
      className="btn btn-ghost btn-sm text-danger"
      confirm={{
        title: "Сбросить расписание?",
        text:
          completedMatches > 0
            ? `Расписание категории будет удалено вместе с результатами (${count(completedMatches, "сыгранный матч", "сыгранных матча", "сыгранных матчей")}). Состав останется.`
            : "Расписание категории будет удалено. Состав останется, жеребьёвку можно провести заново.",
        button: "Сбросить",
        danger: true,
      }}
    >
      Сбросить расписание
    </ActionButton>
  );

  if (format === "americano") {
    return <AmericanoPanel {...props} pending={pending} error={error} done={done} run={run} resetButton={resetButton} />;
  }

  const minimum = 2;
  const label = format === "round_robin" ? "расписание" : format === "groups_playoff" ? "группы и сетку" : "сетку";
  // Если результаты уже есть, новая жеребьёвка их удалит — сначала переспрашиваем.
  const draw = (options: ScheduleOptions) => (completedMatches > 0 ? setConfirmReset({ ...options, reset: true }) : run(options));
  return (
    <div className="space-y-4">
      {format === "groups_playoff" ? (
        <GroupsSetup
          activeCount={activeCount}
          hasSchedule={hasSchedule}
          pending={pending}
          plannedGroups={props.groupCount ?? null}
          plannedAdvance={props.advance ?? null}
          thirdPlace={props.thirdPlace ?? false}
          onDraw={draw}
        />
      ) : (
        <>
          <p className="text-muted text-sm leading-relaxed">
            {format === "round_robin"
              ? "Каждый участник сыграет с каждым. Порядок туров определяется жребием."
              : "Сетка на выбывание. Если участников не 4, 8 или 16 — сильнейшие по посеву проходят первый круг без игры."}
          </p>
          {format === "single_elimination" && (
            <SeedingChoice
              disabled={pending || activeCount < minimum}
              onPick={(seeding) => draw({ seeding })}
              label={hasSchedule ? "Пересоздать: посев по рейтингу" : "Сетка с посевом по рейтингу"}
            />
          )}
          {format === "round_robin" && (
            <button type="button" className="btn btn-primary" disabled={pending || activeCount < minimum} onClick={() => draw({})}>
              {pending ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <Dices className="size-4" aria-hidden />}
              {hasSchedule ? "Провести жеребьёвку заново" : "Составить расписание"}
            </button>
          )}
          {activeCount < minimum && <p className="text-muted text-sm">Нужно минимум 2 участника.</p>}
        </>
      )}
      <ErrorNote>{error}</ErrorNote>
      <DoneNote show={done && !pending} />
      {resetButton}

      <Dialog open={confirmReset !== null} onClose={() => setConfirmReset(null)} title="Провести жеребьёвку заново?">
        <div className="space-y-4">
          <p className="text-muted text-sm leading-relaxed">
            В категории уже есть результаты ({count(completedMatches, "матч", "матча", "матчей")}). Новая жеребьёвка
            составит {label} заново, а внесённые результаты удалит.
          </p>
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <button type="button" className="btn btn-ghost" onClick={() => setConfirmReset(null)}>
              Отмена
            </button>
            <button type="button" className="btn btn-danger" disabled={pending} onClick={() => confirmReset && run(confirmReset)}>
              {pending && <Loader2 className="size-4 animate-spin" aria-hidden />}
              Удалить результаты и пересоздать
            </button>
          </div>
        </div>
      </Dialog>
    </div>
  );
}

function DoneNote({ show }: { show: boolean }) {
  if (!show) return null;
  return (
    <p className="text-brand flex items-center gap-1.5 text-sm font-semibold" role="status">
      <Check className="size-4" aria-hidden />
      Готово — расписание обновлено.
    </p>
  );
}

function SeedingChoice({
  onPick,
  disabled,
  label,
}: {
  onPick: (seeding: "rating" | "random") => void;
  disabled: boolean;
  /** Подпись главной кнопки — жеребьёвки с посевом по рейтингу. */
  label: string;
}) {
  return (
    <div className="flex flex-wrap gap-2">
      <button type="button" className="btn btn-primary" disabled={disabled} onClick={() => onPick("rating")}>
        <Dices className="size-4" aria-hidden />
        {label}
      </button>
      <button type="button" className="btn btn-outline" disabled={disabled} onClick={() => onPick("random")}>
        <Shuffle className="size-4" aria-hidden />
        Случайная жеребьёвка
      </button>
    </div>
  );
}

/** Размеры неравных групп: «5 и 4 участника», «4, 3 и 3 участника». */
function sizesText(sizes: number[]): string {
  const last = sizes[sizes.length - 1];
  return `${sizes.slice(0, -1).join(", ")} и ${count(last, "участник", "участника", "участников")}`;
}

/** Какие круги будут в плей-офф при таком числе кругов. */
const PLAYOFF_STAGES = ["", "сразу финал", "полуфиналы и финал", "четвертьфиналы, полуфиналы и финал", "1/8 финала и дальше до финала"];

function Choice<T extends number>({
  label,
  options,
  value,
  onChange,
  render,
}: {
  label: string;
  options: readonly T[];
  value: T;
  onChange: (value: T) => void;
  render: (option: T) => string;
}) {
  return (
    <div className="flex flex-wrap items-center gap-2" role="radiogroup" aria-label={label}>
      <span className="mr-1 text-sm font-semibold">{label}</span>
      {options.map((option) => (
        <button
          key={option}
          type="button"
          role="radio"
          aria-checked={option === value}
          onClick={() => onChange(option)}
          className={cn(
            "min-h-11 min-w-11 rounded-xl border px-3.5 text-sm font-semibold transition",
            option === value ? "border-brand bg-brand text-brand-ink" : "border-line hover:border-brand/50",
          )}
        >
          {render(option)}
        </button>
      ))}
    </div>
  );
}

/** Группы + плей-офф: сколько групп и сколько участников выходит из каждой. */
function GroupsSetup({
  activeCount,
  hasSchedule,
  pending,
  plannedGroups,
  plannedAdvance,
  thirdPlace,
  onDraw,
}: {
  activeCount: number;
  hasSchedule: boolean;
  pending: boolean;
  plannedGroups: number | null;
  plannedAdvance: number | null;
  thirdPlace: boolean;
  onDraw: (options: ScheduleOptions) => void;
}) {
  const options = groupCountOptions(activeCount);
  const [groups, setGroups] = useState(
    plannedGroups !== null && options.includes(plannedGroups) ? plannedGroups : recommendedGroups(activeCount),
  );
  const [advance, setAdvance] = useState<number>(plannedAdvance ?? 2);

  if (options.length === 0) {
    return (
      <p className="text-muted text-sm leading-relaxed">
        Для групп нужно минимум 6 участников — две группы по три; сейчас {activeCount}. Добавьте участников на вкладке
        «Участники». Для небольшого состава лучше подойдёт круговой турнир.
      </p>
    );
  }

  const plan = groupsPlan(activeCount, groups, advance);
  const equal = plan.sizes.every((n) => n === plan.sizes[0]);
  const playoffMatches = plan.playoffMatches + (thirdPlace && plan.playoffRounds >= 2 ? 1 : 0);

  return (
    <div className="space-y-4">
      <p className="text-muted text-sm leading-relaxed">
        Сначала группы: в каждой все играют со всеми. Затем лучшие из групп выходят в сетку плей-офф — она заполнится сама,
        когда группы будут доиграны.
      </p>
      <Choice label="Групп" options={options} value={groups} onChange={setGroups} render={String} />
      <Choice
        label="Из группы выходят"
        options={ADVANCE_OPTIONS}
        value={advance}
        onChange={setAdvance}
        render={(n) => (n === 1 ? "только победитель" : "двое лучших")}
      />
      <p className="text-sm leading-relaxed">
        <span className="font-bold">
          {count(groups, "группа", "группы", "групп")}{" "}
          {equal
            ? `по ${count(plan.sizes[0], "участнику", "участника", "участников")}`
            : `— ${sizesText(plan.sizes)}`}
          .
        </span>{" "}
        <span className="text-muted">
          В плей-офф выходят {plan.qualifiers}: {PLAYOFF_STAGES[plan.playoffRounds] ?? "сетка на выбывание"}.
          {plan.byes.length > 0 && ` Первый круг без игры проходят: ${plan.byes.map(qualifierLabel).join(", ")}.`} Всего
          матчей: {plan.groupMatches} в группах и {playoffMatches} в плей-офф.
        </span>
      </p>
      <SeedingChoice
        disabled={pending}
        onPick={(seeding) => onDraw({ seeding, groups, advance })}
        label={hasSchedule ? "Пересоздать: посев по рейтингу" : "Группы с посевом по рейтингу"}
      />
      <p className="text-muted text-[13px] leading-relaxed">
        При посеве по рейтингу сильнейшие расходятся по разным группам. Соперники по группе в плей-офф попадают в разные
        половины сетки.
      </p>
    </div>
  );
}

function AmericanoPanel({
  activeCount,
  courtCount,
  hasSchedule,
  lockedRound,
  plannedRounds,
  pending,
  error,
  done,
  run,
  resetButton,
}: Props & {
  pending: boolean;
  error: string | null;
  done: boolean;
  run: (options: ScheduleOptions) => void;
  resetButton: React.ReactNode;
}) {
  const plan = americanoPlan(activeCount, courtCount);
  const minRounds = Math.max(1, lockedRound);
  const [rounds, setRounds] = useState(Math.max(minRounds, plannedRounds ?? plan.recommended));

  if (plan.activeCourts === 0) {
    return (
      <div className="space-y-3">
        <p className="text-muted text-sm leading-relaxed">
          Для американо нужно минимум 4 участника в категории — сейчас {activeCount}. Добавьте игроков на вкладке
          «Участники».
        </p>
        {resetButton}
      </div>
    );
  }

  const per = matchesPerPlayer(activeCount, courtCount, rounds);
  const fair = per.min === per.max;
  const nextFair = plan.fairStep > 1 ? Math.ceil(rounds / plan.fairStep) * plan.fairStep : rounds;

  return (
    <div className="space-y-4">
      <p className="text-sm leading-relaxed">
        <span className="font-bold">
          {count(activeCount, "игрок", "игрока", "игроков")}, {count(courtCount, "корт", "корта", "кортов")}.
        </span>{" "}
        <span className="text-muted">
          В каждом раунде играют {plan.playing}
          {plan.resting > 0
            ? `, ${count(plan.resting, "человек пропускает", "человека пропускают", "человек пропускают")} — по очереди.`
            : ", никто не пропускает."}
          {plan.activeCourts < courtCount &&
            ` Задействовано кортов: ${plan.activeCourts} — на остальные не хватает игроков.`}
        </span>
      </p>

      <div className="flex flex-wrap items-center gap-4">
        <div className="flex items-center gap-2">
          <span className="text-sm font-semibold">Раундов</span>
          <button
            type="button"
            className="btn btn-outline size-11 px-0"
            onClick={() => setRounds((r) => Math.max(minRounds, r - 1))}
            disabled={rounds <= minRounds}
            aria-label="Меньше раундов"
          >
            <Minus className="size-4" aria-hidden />
          </button>
          <span className="num w-8 text-center text-2xl font-semibold" aria-live="polite">
            {rounds}
          </span>
          <button
            type="button"
            className="btn btn-outline size-11 px-0"
            onClick={() => setRounds((r) => Math.min(30, r + 1))}
            disabled={rounds >= 30}
            aria-label="Больше раундов"
          >
            <Plus className="size-4" aria-hidden />
          </button>
        </div>
        <p className="text-muted text-[13px] leading-relaxed">
          {fair ? (
            <>
              Каждый сыграет <span className="text-ink font-bold">{count(per.max, "матч", "матча", "матчей")}</span>.
            </>
          ) : (
            <>
              Матчей у игроков будет не поровну: от {per.min} до {per.max}.{" "}
              <button type="button" className="text-brand font-semibold" onClick={() => setRounds(nextFair)}>
                Сделать {nextFair} — тогда поровну
              </button>
            </>
          )}{" "}
          Примерно {duration(rounds)} игры.
          {plan.fullCircle !== null && rounds === plan.fullCircle && " Полный круг: каждый сыграет в паре с каждым."}
        </p>
      </div>

      <ErrorNote>{error}</ErrorNote>
      <DoneNote show={done && !pending} />

      <div className="flex flex-wrap items-center gap-2">
        {!hasSchedule && (
          <button type="button" className="btn btn-primary" disabled={pending} onClick={() => run({ rounds })}>
            {pending ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <Dices className="size-4" aria-hidden />}
            Провести жеребьёвку
          </button>
        )}
        {hasSchedule && lockedRound === 0 && (
          <button type="button" className="btn btn-primary" disabled={pending} onClick={() => run({ rounds })}>
            {pending ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <Shuffle className="size-4" aria-hidden />}
            Перемешать заново
          </button>
        )}
        {hasSchedule && lockedRound > 0 && (
          <button type="button" className="btn btn-primary" disabled={pending} onClick={() => run({ rounds })}>
            {pending ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <Shuffle className="size-4" aria-hidden />}
            Пересобрать оставшиеся раунды
          </button>
        )}
        {resetButton}
      </div>
      {hasSchedule && lockedRound > 0 && (
        <p className="text-muted text-[13px] leading-relaxed">
          Раунды 1–{lockedRound} с результатами сохранятся. Остальные составятся заново — с учётом того, кто с кем уже
          играл и кто пропускал.
        </p>
      )}
    </div>
  );
}
