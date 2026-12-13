"use client";

import { useState } from "react";
import { ArrowLeftRight, Check, Coffee, PencilLine } from "lucide-react";
import { cn } from "@/lib/format";
import { MatchLines } from "../match-lines";
import { useMe } from "../me/use-me";
import { ScoreDialog } from "./score-dialog";
import { SubstituteDialog } from "./substitute-dialog";
import type { BoardProps, MatchItem, RoundItem } from "./types";

const includes = (match: MatchItem, id: number | null) =>
  id !== null && (match.a.ids.includes(id) || match.b.ids.includes(id));

/** Что откроется по нажатию на матч: счёт, только замена игрока (турнир ещё не начат) или ничего. */
type CardAction = "score" | "swap" | null;

function MatchCard({
  match,
  me,
  action,
  onOpen,
  compact = false,
}: {
  match: MatchItem;
  me: number | null;
  action: CardAction;
  onOpen: () => void;
  compact?: boolean;
}) {
  const editable = action !== null;
  const played = match.status === "completed" || match.status === "walkover";
  const mine = includes(match, me);
  const isBye = match.status === "bye";

  const body = (
    <>
      <div className="mb-2 flex items-center justify-between gap-2">
        <span className="eyebrow">
          {match.group && `Группа ${match.group} · `}
          {match.bracket === "third" ? "За 3-е место" : match.court ? `Корт ${match.court}` : isBye ? "Без игры" : "Корт по готовности"}
        </span>
        <span className="text-[11px] font-semibold">
          {match.status === "walkover" && <span className="text-muted">неявка</span>}
          {isBye && <span className="text-muted">проходит дальше</span>}
          {mine && !played && !isBye && <span className="text-brand">ваш матч</span>}
          {!played && !isBye && action === "score" && !mine && (
            <span className="text-brand inline-flex items-center gap-1">
              <PencilLine className="size-3" aria-hidden />
              счёт
            </span>
          )}
          {action === "swap" && !mine && (
            <span className="text-brand inline-flex items-center gap-1">
              <ArrowLeftRight className="size-3" aria-hidden />
              замена
            </span>
          )}
        </span>
      </div>
      <MatchLines
        a={match.a}
        b={isBye && match.b.names.length === 0 ? null : match.b}
        sets={match.sets}
        winner={match.winner}
        me={me}
      />
    </>
  );

  const className = cn(
    "block w-full rounded-2xl border p-3.5 text-left transition",
    compact ? "bg-surface" : "bg-surface-2/70",
    mine ? "border-brand/60 ring-brand/15 ring-4" : "border-line",
    editable && "hover:border-brand/60 active:scale-[0.99]",
  );

  if (!editable) return <div className={className}>{body}</div>;
  return (
    <button
      type="button"
      className={className}
      onClick={onOpen}
      aria-label={`${action === "swap" ? "Заменить игрока" : played ? "Изменить счёт" : "Внести счёт"}: ${match.a.names.join(" / ") || "—"} — ${match.b.names.join(" / ") || "—"}`}
    >
      {body}
    </button>
  );
}

function RoundCard({
  round,
  isCurrent,
  me,
  actionFor,
  onOpen,
}: {
  round: RoundItem;
  isCurrent: boolean;
  me: number | null;
  actionFor: (m: MatchItem) => CardAction;
  onOpen: (m: MatchItem) => void;
}) {
  const iRest = me !== null && round.byes.some((b) => b.id === me);
  return (
    <section
      id={`round-${round.round}`}
      className={cn("card scroll-mt-24 p-4", isCurrent && "border-brand/50 ring-brand/10 ring-4")}
    >
      <header className="mb-3 flex items-center justify-between gap-2">
        <h3 className="font-display text-base font-semibold">{round.name}</h3>
        {isCurrent ? (
          <span className="chip bg-ball text-ball-ink">Сейчас</span>
        ) : round.complete ? (
          <span className="chip text-muted">
            <Check className="size-3" aria-hidden />
            сыгран
          </span>
        ) : null}
      </header>
      <div className="space-y-2.5">
        {round.matches.map((match) => (
          <MatchCard key={match.id} match={match} me={me} action={actionFor(match)} onOpen={() => onOpen(match)} />
        ))}
      </div>
      {round.byes.length > 0 && (
        <p className={cn("mt-3 flex items-start gap-2 text-[13px]", iRest ? "text-ink font-semibold" : "text-muted")}>
          <Coffee className="mt-0.5 size-3.5 shrink-0" aria-hidden />
          <span>
            Пропускают:{" "}
            {round.byes.map((b, i) => (
              <span key={b.id}>
                {i > 0 && ", "}
                <span className={cn(b.id === me && "bg-ball text-ball-ink rounded px-1")}>{b.name}</span>
              </span>
            ))}
          </span>
        </p>
      )}
    </section>
  );
}

/** Сетка на выбывание: колонка на каждый круг. */
function BracketView({
  title,
  rounds,
  me,
  actionFor,
  onOpen,
}: {
  title: string | null;
  rounds: RoundItem[];
  me: number | null;
  actionFor: (m: MatchItem) => CardAction;
  onOpen: (m: MatchItem) => void;
}) {
  // Если у сетки есть свой заголовок, названия кругов уходят на уровень ниже.
  const RoundHeading = title ? "h4" : "h3";
  return (
    <section>
      {title && <h3 className="font-display mb-3 text-base font-semibold">{title}</h3>}
      <div className="-mx-4 overflow-x-auto px-4 pb-2 sm:mx-0 sm:px-0">
        <div className="flex min-w-max items-stretch gap-4">
          {rounds.map((round) => (
            <div key={round.key} className="flex w-64 flex-col">
              <RoundHeading className={cn("font-display mb-3 text-sm font-semibold", title && "text-muted")}>
                {round.name}
              </RoundHeading>
              <div className="flex flex-1 flex-col justify-around gap-3">
                {round.matches.map((match) => (
                  <MatchCard key={match.id} match={match} me={me} action={actionFor(match)} onOpen={() => onOpen(match)} compact />
                ))}
              </div>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

export function ScheduleBoard(props: BoardProps) {
  const { rounds, canScore, canSubstitute, live, currentRound, lockedNote } = props;
  // Выбор «это я» делается в блоке «Ваш следующий матч» над расписанием; здесь только подсветка.
  const [me] = useMe();
  const [opened, setOpened] = useState<{ id: number; swap: boolean } | null>(null);

  const meHere = me ?? null;
  const all = rounds.flatMap((r) => r.matches);
  const active = opened === null ? null : (all.find((m) => m.id === opened.id) ?? null);
  const canEdit = (m: MatchItem) => canScore && m.status !== "bye" && m.a.ids.length > 0 && m.b.ids.length > 0;
  // Заменить можно в несыгранном матче раунда, в котором кто-то отдыхает.
  const resting = new Map(rounds.map((r) => [r.round, r.byes.length]));
  const canSwap = (m: MatchItem) => canSubstitute && m.status === "scheduled" && (resting.get(m.round) ?? 0) > 0;
  const actionFor = (m: MatchItem): CardAction => (canEdit(m) ? "score" : canSwap(m) ? "swap" : null);
  const open = (m: MatchItem) => setOpened({ id: m.id, swap: !canEdit(m) });

  // Раунды и туры (в том числе групповые) идут карточками, плей-офф и утешительная сетка — сетками.
  const league = rounds.filter((r) => r.stage === "league");
  const playoff = rounds.filter((r) => r.stage === "playoff");
  const consolation = rounds.filter((r) => r.stage === "consolation");
  const hasBrackets = playoff.length > 0 || consolation.length > 0;
  // Пока турнир идёт, наверху — то, что ещё предстоит сыграть; сыгранные раунды уходят вниз.
  const upcoming = live ? league.filter((r) => !r.complete) : league;
  const finished = live ? league.filter((r) => r.complete) : [];
  // Когда группы доиграны, главное на странице — сетка.
  const bracketsFirst = league.every((r) => r.complete);
  const roundCard = (round: RoundItem) => (
    <RoundCard
      key={round.key}
      round={round}
      isCurrent={live && round.round === currentRound}
      me={meHere}
      actionFor={actionFor}
      onOpen={open}
    />
  );
  const brackets = hasBrackets && (
    <>
      {playoff.length > 0 && (
        <BracketView
          title={league.length > 0 ? "Плей-офф" : consolation.length > 0 ? "Основная сетка" : null}
          rounds={playoff}
          me={meHere}
          actionFor={actionFor}
          onOpen={open}
        />
      )}
      {consolation.length > 0 && (
        <BracketView
          title="Утешительная сетка"
          rounds={consolation}
          me={meHere}
          actionFor={actionFor}
          onOpen={open}
        />
      )}
    </>
  );

  return (
    <div className="space-y-4">
      {bracketsFirst && brackets}
      {live && league.length > 0 && upcoming.length === 0 && !hasBrackets && (
        <p className="card text-muted p-4 text-center text-sm">Все матчи этой категории сыграны.</p>
      )}
      {upcoming.length > 0 && (
        <>
          {hasBrackets && <h3 className="font-display text-base font-semibold">Групповой этап</h3>}
          <div className="grid items-start gap-3 md:grid-cols-2">{upcoming.map(roundCard)}</div>
        </>
      )}
      {!bracketsFirst && brackets}
      {finished.length > 0 && (
        <>
          <h3 className="font-display text-muted pt-2 text-sm font-semibold">
            {hasBrackets ? "Групповой этап: сыгранные туры" : "Сыгранные раунды"}
          </h3>
          <div className="grid items-start gap-3 md:grid-cols-2">{finished.map(roundCard)}</div>
        </>
      )}

      {lockedNote && <p className="text-muted text-center text-[13px]">{lockedNote}</p>}

      {active && opened?.swap && (
        <SubstituteDialog key={`swap-${active.id}`} match={active} rounds={rounds} onClose={() => setOpened(null)} />
      )}
      {active && !opened?.swap && (
        <ScoreDialog
          key={active.id}
          match={active}
          formatKey={props.formatKey}
          americano={props.americano}
          isAdmin={props.isAdmin}
          onClose={() => setOpened(null)}
          onSubstitute={canSwap(active) ? () => setOpened({ id: active.id, swap: true }) : undefined}
        />
      )}
    </div>
  );
}
