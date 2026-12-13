"use client";

import { useMemo, useState, useTransition } from "react";
import { Loader2 } from "lucide-react";
import { cn } from "@/lib/format";
import { planSubstitution, type LineupRound } from "@/lib/substitution";
import { substitutePlayer } from "@/server/actions/matches";
import { Dialog, ErrorNote } from "../dialog";
import type { MatchItem, RoundItem } from "./types";

function Pick({ name, selected, onClick }: { name: string; selected: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      onClick={onClick}
      className={cn(
        "min-h-12 truncate rounded-xl border px-3 text-sm font-semibold transition active:scale-95",
        selected ? "border-brand bg-brand text-brand-ink" : "border-line bg-surface hover:border-brand/50",
      )}
    >
      {name}
    </button>
  );
}

/**
 * Американо: замена игрока несыгранного матча на того, кто отдыхает в этом раунде.
 * Перед сохранением показывает, что именно изменится в расписании.
 */
export function SubstituteDialog({
  match,
  rounds,
  onClose,
}: {
  match: MatchItem;
  rounds: RoundItem[];
  onClose: () => void;
}) {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const round = rounds.find((r) => r.round === match.round);
  const resting = round?.byes ?? [];
  const [outId, setOutId] = useState<number | null>(null);
  const [inId, setInId] = useState<number | null>(resting.length === 1 ? resting[0].id : null);

  const { lineup, names, roundNames, courts } = useMemo(() => {
    const names = new Map<number, string>();
    const courts = new Map<number, string | null>();
    for (const r of rounds) {
      for (const m of r.matches) {
        courts.set(m.id, m.court);
        for (const side of [m.a, m.b]) side.ids.forEach((id, i) => names.set(id, side.names[i] ?? ""));
      }
      for (const b of r.byes) names.set(b.id, b.name);
    }
    const lineup: LineupRound[] = rounds.map((r) => ({
      round: r.round,
      matches: r.matches.map((m) => ({ id: m.id, status: m.status, a: m.a.ids, b: m.b.ids })),
      byes: r.byes.map((b) => b.id),
    }));
    return { lineup, names, courts, roundNames: new Map(rounds.map((r) => [r.round, r.name])) };
  }, [rounds]);

  const players = [...match.a.ids, ...match.b.ids];
  const result = outId !== null && inId !== null ? planSubstitution(lineup, match.round, outId, inId) : null;
  const plan = result?.ok ? result.plan : null;
  const name = (id: number) => names.get(id) ?? "—";
  const where = (step: { round: number; matchId: number }) => {
    const court = courts.get(step.matchId);
    return `${roundNames.get(step.round) ?? `Раунд ${step.round}`}${court ? `, корт ${court}` : ""}`;
  };

  const confirm = () => {
    if (outId === null || inId === null) return;
    setError(null);
    startTransition(async () => {
      const res = await substitutePlayer(match.id, outId, inId);
      if (res.ok) onClose();
      else setError(res.error);
    });
  };

  return (
    <Dialog
      open
      onClose={onClose}
      title="Замена игрока"
      description={`${match.roundName}${match.court ? ` · корт ${match.court}` : ""}`}
      footer={
        <>
          <button type="button" className="btn btn-outline" onClick={onClose} disabled={pending}>
            Отмена
          </button>
          <button type="button" className="btn btn-primary" onClick={confirm} disabled={pending || !plan}>
            {pending && <Loader2 className="size-4 animate-spin" aria-hidden />}
            Заменить
          </button>
        </>
      }
    >
      <div className="space-y-5">
        <fieldset>
          <legend className="mb-2 text-sm font-semibold">Кто не может играть этот матч</legend>
          <div className="grid grid-cols-2 gap-2">
            {players.map((id) => (
              <Pick key={id} name={name(id)} selected={outId === id} onClick={() => setOutId(id)} />
            ))}
          </div>
        </fieldset>

        <fieldset>
          <legend className="mb-2 text-sm font-semibold">Кто сыграет вместо него</legend>
          {resting.length === 0 ? (
            <p className="text-muted text-sm">В этом раунде никто не отдыхает — заменить не на кого.</p>
          ) : (
            <div className="grid grid-cols-2 gap-2">
              {resting.map((b) => (
                <Pick key={b.id} name={b.name} selected={inId === b.id} onClick={() => setInId(b.id)} />
              ))}
            </div>
          )}
          <p className="text-muted mt-2 text-xs">Заменить можно на того, кто пропускает этот раунд.</p>
        </fieldset>

        {plan && (
          <div className="border-line space-y-2 rounded-2xl border p-3.5 text-sm leading-relaxed">
            <p>
              <span className="font-semibold">{where(plan.swap)}:</span> играет {name(plan.swap.in)},{" "}
              {name(plan.swap.out)} отдыхает.
            </p>
            {plan.back ? (
              <>
                <p>
                  <span className="font-semibold">{where(plan.back)}:</span> играет {name(plan.back.in)},{" "}
                  {name(plan.back.out)} отдыхает.
                </p>
                <p className="text-muted">Матчей у обоих останется столько же. Остальное расписание не меняется.</p>
              </>
            ) : (
              <p className="bg-gold-soft rounded-xl px-3 py-2">
                Обратной замены не будет: в оставшихся раундах нет такого, где {name(plan.swap.out)} отдыхает, а{" "}
                {name(plan.swap.in)} играет. {name(plan.swap.out)} сыграет на один матч меньше, а {name(plan.swap.in)} — на
                один больше. Места считаются по сумме очков.
              </p>
            )}
            {plan.repeatPartners.map(([x, y]) => (
              <p key={`${x}-${y}`} className="text-muted">
                {name(x)} и {name(y)} ещё раз окажутся в одной паре.
              </p>
            ))}
          </div>
        )}

        <ErrorNote>{error ?? (result && !result.ok ? result.error : null)}</ErrorNote>
      </div>
    </Dialog>
  );
}
