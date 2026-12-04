import type { ReactNode } from "react";
import Link from "next/link";
import { ChevronLeft, Mars, Venus } from "lucide-react";
import type { DivisionColor, Gender, Player, TournamentStatus } from "@/db/schema";
import { cn, formatNtrp, initials } from "@/lib/format";
import { DIVISION_COLOR_CLASS, STATUS_LABEL } from "@/lib/labels";

const AVATAR_SIZE = {
  xs: "size-6 text-[9px]",
  sm: "size-8 text-[11px]",
  md: "size-10 text-[13px]",
  lg: "size-16 text-xl",
  xl: "size-28 text-4xl sm:size-32",
} as const;

/** Портрет игрока: фото, а если его нет — инициалы на цветном фоне. */
export function Avatar({
  player,
  size = "md",
  className,
}: {
  player: Pick<Player, "id" | "firstName" | "lastName" | "photoVersion">;
  size?: keyof typeof AVATAR_SIZE;
  className?: string;
}) {
  const hue = (player.id * 47 + 150) % 360;
  const base = cn("shrink-0 overflow-hidden rounded-full", AVATAR_SIZE[size], className);
  if (player.photoVersion > 0) {
    return (
      // eslint-disable-next-line @next/next/no-img-element -- фото отдаёт наш собственный обработчик из базы
      <img
        src={`/api/photo/${player.id}?v=${player.photoVersion}`}
        alt=""
        loading="lazy"
        className={cn(base, "bg-ink/5 object-cover")}
      />
    );
  }
  return (
    <span
      aria-hidden
      className={cn(base, "font-display grid place-items-center font-semibold text-white")}
      style={{
        background: `linear-gradient(135deg, oklch(0.62 0.13 ${hue}), oklch(0.44 0.11 ${(hue + 40) % 360}))`,
      }}
    >
      {initials(player)}
    </span>
  );
}

export function LevelBadge({ ntrp, className }: { ntrp: number; className?: string }) {
  return (
    <span
      className={cn("bg-brand-soft text-brand num rounded-md px-1.5 py-0.5 text-[11px] font-semibold", className)}
      title={`Уровень NTRP ${formatNtrp(ntrp)}`}
    >
      {formatNtrp(ntrp)}
    </span>
  );
}

export function GenderIcon({ gender, className }: { gender: Gender; className?: string }) {
  const Icon = gender === "M" ? Mars : Venus;
  return (
    <Icon
      className={cn("size-3.5", gender === "M" ? "text-sky-600 dark:text-sky-400" : "text-rose-500", className)}
      aria-label={gender === "M" ? "мужчина" : "женщина"}
    />
  );
}

export function StatusBadge({ status, className }: { status: TournamentStatus; className?: string }) {
  if (status === "live") {
    return (
      <span className={cn("chip bg-ball text-ball-ink", className)}>
        <span className="bg-ball-ink animate-pulse-dot size-1.5 rounded-full" aria-hidden />
        {STATUS_LABEL.live}
      </span>
    );
  }
  return (
    <span className={cn("chip", status === "upcoming" ? "bg-brand-soft text-brand" : "bg-ink/5 text-muted", className)}>
      {STATUS_LABEL[status]}
    </span>
  );
}

export function DivisionDot({ color, className }: { color: DivisionColor; className?: string }) {
  return <span aria-hidden className={cn("size-2.5 shrink-0 rounded-full", DIVISION_COLOR_CLASS[color].dot, className)} />;
}

export function BackLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <Link
      href={href}
      className="text-muted hover:text-ink -ml-1 inline-flex items-center gap-0.5 text-sm font-semibold transition"
    >
      <ChevronLeft className="size-4" aria-hidden />
      {children}
    </Link>
  );
}

export function PageHeader({
  title,
  subtitle,
  action,
}: {
  title: string;
  subtitle?: ReactNode;
  action?: ReactNode;
}) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-x-4 gap-y-3">
      <div className="min-w-0">
        <h1 className="page-title">{title}</h1>
        {subtitle && <p className="text-muted mt-1.5 text-sm">{subtitle}</p>}
      </div>
      {action}
    </div>
  );
}

export function EmptyState({
  icon,
  title,
  text,
  action,
}: {
  icon?: ReactNode;
  title: string;
  text?: ReactNode;
  action?: ReactNode;
}) {
  return (
    <div className="border-line bg-surface/60 flex flex-col items-center rounded-2xl border border-dashed px-6 py-12 text-center">
      {icon && <div className="bg-brand-soft text-brand mb-4 grid size-12 place-items-center rounded-2xl">{icon}</div>}
      <p className="font-display text-base font-semibold">{title}</p>
      {text && <p className="text-muted mt-1.5 max-w-sm text-sm leading-relaxed">{text}</p>}
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}

export function SectionTitle({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return (
    <div className="mb-3 flex items-center justify-between gap-3">
      <h2 className="font-display text-lg font-semibold tracking-tight">{children}</h2>
      {action}
    </div>
  );
}

/** Заглушка на время загрузки страницы. */
export function PageSkeleton({ rows = 4 }: { rows?: number }) {
  return (
    <div className="space-y-4" aria-busy="true" aria-label="Загрузка">
      <div className="skeleton h-9 w-56" />
      <div className="skeleton h-4 w-72 max-w-full" />
      <div className="grid gap-3 pt-3">
        {Array.from({ length: rows }, (_, i) => (
          <div key={i} className="skeleton h-20" />
        ))}
      </div>
    </div>
  );
}

/** Линии корта — декоративный фон шапки. */
export function CourtArt() {
  return (
    <svg
      aria-hidden
      viewBox="0 0 400 240"
      preserveAspectRatio="xMaxYMid slice"
      className="pointer-events-none absolute inset-y-0 right-0 h-full w-2/3 opacity-[0.13]"
      fill="none"
      stroke="white"
      strokeWidth="2"
    >
      <rect x="60" y="20" width="420" height="200" />
      <line x1="60" y1="48" x2="480" y2="48" />
      <line x1="60" y1="192" x2="480" y2="192" />
      <line x1="170" y1="48" x2="170" y2="192" />
      <line x1="370" y1="48" x2="370" y2="192" />
      <line x1="170" y1="120" x2="370" y2="120" />
      <line x1="270" y1="12" x2="270" y2="228" strokeWidth="3" />
    </svg>
  );
}
