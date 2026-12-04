import { Suspense } from "react";
import Link from "next/link";
import { LogIn, LogOut } from "lucide-react";
import { featuredTournament } from "@/lib/club";
import { CLUB_NAME, CLUB_SHORT } from "@/lib/labels";
import { logout } from "@/server/actions/auth";
import { getAccess } from "@/server/auth";
import { getClub } from "@/server/data";
import { DesktopNav, MobileNav } from "./nav-links";

export function Logo() {
  return (
    <Link href="/" className="group flex items-center gap-2.5" aria-label={`${CLUB_SHORT} — на главную`}>
      <BallMark className="size-9 transition group-hover:rotate-12" />
      <span className="flex flex-col leading-none">
        <span className="font-display text-[17px] font-bold tracking-tight">{CLUB_SHORT}</span>
        <span className="text-muted mt-0.5 hidden text-[10px] font-semibold tracking-wide sm:block">{CLUB_NAME}</span>
      </span>
    </Link>
  );
}

/** Теннисный мяч — знак клуба. */
export function BallMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 48 48" className={className} aria-hidden>
      <circle cx="24" cy="24" r="22" fill="var(--ball)" />
      <path
        d="M6.5 11.5C14 16 18.5 21 18.5 24S14 32 6.5 36.5M41.5 11.5C34 16 29.5 21 29.5 24s4.5 8 12 12.5"
        fill="none"
        stroke="var(--ball-ink)"
        strokeOpacity="0.55"
        strokeWidth="2.6"
        strokeLinecap="round"
      />
    </svg>
  );
}

export function SiteHeader() {
  return (
    <header className="border-line/70 bg-bg/85 sticky top-0 z-40 border-b backdrop-blur-xl">
      <div className="mx-auto flex h-14 max-w-6xl items-center justify-between gap-3 px-4 sm:h-16 sm:px-6">
        <Logo />
        <Suspense fallback={<DesktopNav interactive={false} />}>
          <DesktopNav />
        </Suspense>
        <div className="flex min-w-0 items-center justify-end md:w-44">
          <Suspense fallback={null}>
            <LivePill />
          </Suspense>
        </div>
      </div>
    </header>
  );
}

/** Метка «идёт турнир» в шапке — видна на всех страницах. */
async function LivePill() {
  const club = await getClub();
  const featured = featuredTournament(club);
  if (!featured || featured.tournament.status !== "live") return null;
  return (
    <Link
      href={`/tournaments/${featured.tournament.id}`}
      className="bg-ball text-ball-ink flex max-w-full items-center gap-2 rounded-full py-1.5 pr-3.5 pl-3 text-xs font-bold"
    >
      <span className="bg-ball-ink animate-pulse-dot size-2 shrink-0 rounded-full" aria-hidden />
      <span className="truncate">Идёт: {featured.tournament.name}</span>
    </Link>
  );
}

export function MobileTabBar() {
  return (
    <Suspense fallback={<MobileNav interactive={false} />}>
      <MobileNav />
    </Suspense>
  );
}

export function SiteFooter() {
  return (
    <footer className="border-line/70 text-muted mt-auto border-t pb-24 md:pb-0">
      <div className="mx-auto flex max-w-6xl flex-col items-start justify-between gap-3 px-4 py-6 text-xs sm:flex-row sm:items-center sm:px-6">
        <p className="flex items-center gap-2">
          <BallMark className="size-4" />
          {CLUB_NAME}
        </p>
        <Suspense fallback={null}>
          <OrganizerStatus />
        </Suspense>
      </div>
    </footer>
  );
}

async function OrganizerStatus() {
  const access = await getAccess();
  if (!access.passwordSet) {
    return <p>Режим организатора открыт — пароль не задан (подходит, пока сайт работает только у вас).</p>;
  }
  if (!access.admin) {
    return (
      <Link href="/login" className="hover:text-ink inline-flex items-center gap-1.5 font-semibold">
        <LogIn className="size-3.5" aria-hidden />
        Вход для организатора
      </Link>
    );
  }
  return (
    <form action={logout}>
      <button type="submit" className="hover:text-ink inline-flex items-center gap-1.5 font-semibold">
        <LogOut className="size-3.5" aria-hidden />
        Выйти из режима организатора
      </button>
    </form>
  );
}
