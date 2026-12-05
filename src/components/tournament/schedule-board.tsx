"use client";

import { useState, useSyncExternalStore } from "react";
import { Check, Coffee, PencilLine } from "lucide-react";
import { cn } from "@/lib/format";
import { ScoreDialog } from "./score-dialog";
import type { BoardProps, MatchItem, RoundItem, SideItem } from "./types";

// --- «Мои матчи»: выбор игрока хранится в браузере ---
const ME_KEY = "tfa:me";
const ME_EVENT = "tfa:me-change";

function subscribeMe(callback: () => void) {
  window.addEventListener("storage", callback);
  window.addEventListener(ME_EVENT, callback);
  return () => {
    window.removeEventListener("storage", callback);
    window.removeEventListener(ME_EVENT, callback);
  };
}

function useMe(): [number | null, (id: number | null) => void] {
  const raw = useSyncExternalStore(
    subscribeMe,
    () => window.localStorage.getItem(ME_KEY),
    () => null,
  );
  const set = (id: number | null) => {
    if (id === null) window.localStorage.removeItem(ME_KEY);
    else window.localStorage.setItem(ME_KEY, String(id));
    window.dispatchEvent(new Event(ME_EVENT));
  };
  const parsed = raw === null ? null : Number(raw);
  return [parsed !== null && Number.isInteger(parsed) ? parsed : null, set];
}

const includes = (match: MatchItem, id: number | null) =>
  id !== null && (match.a.ids.includes(id) || match.b.ids.includes(id));

function SideRow({
  side,
  sets,
  index,
  state,
  me,
}: {
  side: SideItem;
  sets: MatchItem["sets"];
  index: 0 | 1;
  state: "win" | "loss" | "none";
  me: number | null;
}) {
  const known = side.names.length > 0;
  return (
    <div className="flex items-center gap-3">
      <p
        className={cn(
          "min-w-0 flex-1 text-[15px] leading-snug",
          state === "win" && "font-bold",
          state === "loss" && "text-muted",
          state === "none" && "font-semibold",
          !known && "text-muted font-normal italic",
        )}
      >
        {side.seed ? <span className="text-muted num mr-1.5 text-[11px] font-semibold">{side.seed}</span> : null}
        {known
          ? side.names.map((name, i) => (
              <span key={i} className="inline-block">
                {i > 0 && <span className="text-muted mx-1.5 font-normal">/</span>}
                <span className={cn(side.ids[i] === me && "bg-ball text-ball-ink rounded px-1")}>{name}</span>
              </span>
            ))
          : (side.placeholder ?? "ожидается")}
      </p>
      {sets && sets.length > 0 && (
        <div className="flex shrink-0 gap-2">
          {sets.map((set, i) => (
            <span
              key={i}
              className={cn(
                "num w-5 text-center text-lg font-semibold",
                set[index] > set[1 - index] ? "text-ink" : "text-muted",
              )}
            >
              {set[index]}
            </span>
          ))}
        </div>
      )}
      {state === "win" && known && (!sets || sets.length === 0) && (
        <Check className="text-brand size-4 shrink-0" aria-label="победа" />
      )}
    </div>
  );
}

function MatchCard({
  match,
  me,
  editable,
  onOpen,
  compact = false,
}: {
  match: MatchItem;
  me: number | null;
  editable: boolean;
  onOpen: () => void;
  compact?: boolean;
}) {
  const played = match.status === "completed" || match.status === "walkover";
  const mine = includes(match, me);
  const state = (side: "A" | "B") => (match.winner === null ? "none" : match.winner === side ? "win" : "loss");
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
          {!played && !isBye && editable && !mine && (
            <span className="text-brand inline-flex items-center gap-1">
              <PencilLine className="size-3" aria-hidden />
              счёт
            </span>
          )}
        </span>
      </div>
      <div className="space-y-1.5">
        <SideRow side={match.a} sets={match.sets} index={0} state={state("A")} me={me} />
        {!(isBye && match.b.names.length === 0) && (
          <>
            <div className="bg-line h-px" aria-hidden />
            <SideRow side={match.b} sets={match.sets} index={1} state={state("B")} me={me} />
          </>
        )}
      </div>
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
      aria-label={`${played ? "Изменить счёт" : "Внести счёт"}: ${match.a.names.join(" / ") || "—"} — ${match.b.names.join(" / ") || "—"}`}
    >
      {body}
    </button>
  );
}

function RoundCard({
  round,
  isCurrent,
  me,
  canEdit,
  onOpen,
}: {
  round: RoundItem;
  isCurrent: boolean;
  me: number | null;
  canEdit: (m: MatchItem) => boolean;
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
          <MatchCard key={match.id} match={match} me={me} editable={canEdit(match)} onOpen={() => onOpen(match)} />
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

/** Подсказка «что у меня дальше» для выбранного игрока. */
function NextUp({ rounds, me }: { rounds: RoundItem[]; me: number }) {
  for (const round of rounds) {
    if (round.complete) continue;
    const match = round.matches.find((m) => m.status === "scheduled" && includes(m, me));
    if (match) {
      const myTeam = match.a.ids.includes(me) ? match.a : match.b;
      const rivals = match.a.ids.includes(me) ? match.b : match.a;
      const partner = myTeam.names.filter((_, i) => myTeam.ids[i] !== me);
      return (
        <p className="text-sm leading-relaxed">
          <span className="font-bold">
            {round.name}
            {match.court ? `, корт ${match.court}` : ""}
          </span>
          {/* Имена заканчиваются инициалом с точкой, поэтому разделяем точкой по центру, а не запятыми. */}
          {partner.length > 0 && <> · партнёр: {partner.join(", ")}</>}
          {rivals.names.length > 0 ? (
            <>
              {" "}
              · {rivals.names.length > 1 ? "соперники" : "соперник"}: {rivals.names.join(" / ")}
            </>
          ) : (
            <> · соперник ещё определяется</>
          )}
        </p>
      );
    }
    if (round.byes.some((b) => b.id === me)) {
      return (
        <p className="text-sm leading-relaxed">
          <span className="font-bold">{round.name}:</span> вы пропускаете — можно отдохнуть.
        </p>
      );
    }
  }
  return <p className="text-muted text-sm">Все ваши матчи сыграны.</p>;
}

/** Сетка на выбывание: колонка на каждый круг. */
function BracketView({
  title,
  rounds,
  me,
  canEdit,
  onOpen,
}: {
  title: string | null;
  rounds: RoundItem[];
  me: number | null;
  canEdit: (m: MatchItem) => boolean;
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
                  <MatchCard key={match.id} match={match} me={me} editable={canEdit(match)} onOpen={() => onOpen(match)} compact />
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
  const { rounds, canScore, live, currentRound, people, lockedNote } = props;
  const [me, setMe] = useMe();
  const [activeId, setActiveId] = useState<number | null>(null);

  const meHere = me !== null && people.some((p) => p.id === me) ? me : null;
  const all = rounds.flatMap((r) => r.matches);
  const active = activeId === null ? null : (all.find((m) => m.id === activeId) ?? null);
  const canEdit = (m: MatchItem) => canScore && m.status !== "bye" && m.a.ids.length > 0 && m.b.ids.length > 0;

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
      canEdit={canEdit}
      onOpen={(m) => setActiveId(m.id)}
    />
  );
  const brackets = hasBrackets && (
    <>
      {playoff.length > 0 && (
        <BracketView
          title={league.length > 0 ? "Плей-офф" : consolation.length > 0 ? "Основная сетка" : null}
          rounds={playoff}
          me={meHere}
          canEdit={canEdit}
          onOpen={(m) => setActiveId(m.id)}
        />
      )}
      {consolation.length > 0 && (
        <BracketView
          title="Утешительная сетка"
          rounds={consolation}
          me={meHere}
          canEdit={canEdit}
          onOpen={(m) => setActiveId(m.id)}
        />
      )}
    </>
  );

  return (
    <div className="space-y-4">
      {people.length > 0 && (
        <div className="card flex flex-col gap-3 p-4 sm:flex-row sm:items-center">
          <label className="flex shrink-0 items-center gap-2.5 text-sm font-semibold" htmlFor="me-select">
            Мои матчи
            <select
              id="me-select"
              className="field min-h-10 w-auto min-w-44 py-0 text-sm"
              value={meHere ?? ""}
              onChange={(e) => setMe(e.target.value ? Number(e.target.value) : null)}
            >
              <option value="">выберите себя</option>
              {people.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </label>
          <div className="border-line min-w-0 flex-1 sm:border-l sm:pl-4">
            {meHere !== null ? (
              <NextUp rounds={rounds} me={meHere} />
            ) : (
              <p className="text-muted text-sm">Выберите себя — ваши матчи подсветятся, а здесь появится ближайшая игра.</p>
            )}
          </div>
        </div>
      )}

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

      {active && (
        <ScoreDialog
          key={active.id}
          match={active}
          formatKey={props.formatKey}
          americano={props.americano}
          isAdmin={props.isAdmin}
          onClose={() => setActiveId(null)}
        />
      )}
    </div>
  );
}
