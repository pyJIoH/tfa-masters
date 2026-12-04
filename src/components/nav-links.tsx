"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { CalendarDays, Home, Medal, Trophy, Users } from "lucide-react";
import { cn } from "@/lib/format";

export const NAV_ITEMS = [
  { href: "/", label: "Главная", icon: Home },
  { href: "/tournaments", label: "Турниры", icon: CalendarDays },
  { href: "/players", label: "Игроки", icon: Users },
  { href: "/rating", label: "Рейтинг", icon: Medal },
  { href: "/champions", label: "Зал славы", icon: Trophy },
] as const;

function isActive(pathname: string | null, href: string): boolean {
  if (pathname === null) return false;
  return href === "/" ? pathname === "/" : pathname === href || pathname.startsWith(`${href}/`);
}

/** Меню в шапке (на широких экранах). active=false — запасной вид, пока адрес страницы неизвестен. */
export function DesktopNav({ interactive = true }: { interactive?: boolean }) {
  return (
    <nav className="hidden items-center gap-1 md:flex" aria-label="Основное меню">
      {NAV_ITEMS.map((item) => (
        <DesktopLink key={item.href} href={item.href} label={item.label} interactive={interactive} />
      ))}
    </nav>
  );
}

function DesktopLink({ href, label, interactive }: { href: string; label: string; interactive: boolean }) {
  return interactive ? <ActiveDesktopLink href={href} label={label} /> : <PlainDesktopLink href={href} label={label} />;
}

const desktopLinkClass = (active: boolean) =>
  cn(
    "rounded-full px-3.5 py-2 text-sm font-semibold transition",
    active ? "bg-ink text-bg" : "text-muted hover:bg-ink/5 hover:text-ink",
  );

function PlainDesktopLink({ href, label }: { href: string; label: string }) {
  return (
    <Link href={href} className={desktopLinkClass(false)}>
      {label}
    </Link>
  );
}

function ActiveDesktopLink({ href, label }: { href: string; label: string }) {
  const active = isActive(usePathname(), href);
  return (
    <Link href={href} className={desktopLinkClass(active)} aria-current={active ? "page" : undefined}>
      {label}
    </Link>
  );
}

/** Нижняя панель на телефоне. */
export function MobileNav({ interactive = true }: { interactive?: boolean }) {
  return (
    <nav
      aria-label="Основное меню"
      className="border-line bg-surface/90 fixed inset-x-0 bottom-0 z-40 border-t backdrop-blur-xl md:hidden"
      style={{ paddingBottom: "env(safe-area-inset-bottom)" }}
    >
      <ul className="mx-auto grid max-w-lg grid-cols-5">
        {NAV_ITEMS.map((item) => (
          <li key={item.href}>
            {interactive ? <ActiveMobileLink {...item} /> : <MobileLinkView {...item} active={false} />}
          </li>
        ))}
      </ul>
    </nav>
  );
}

type Item = (typeof NAV_ITEMS)[number];

function ActiveMobileLink(item: Item) {
  return <MobileLinkView {...item} active={isActive(usePathname(), item.href)} />;
}

function MobileLinkView({ href, label, icon: Icon, active }: Item & { active: boolean }) {
  return (
    <Link
      href={href}
      aria-current={active ? "page" : undefined}
      className={cn(
        "flex min-h-14 flex-col items-center justify-center gap-0.5 text-[10.5px] font-semibold transition",
        active ? "text-brand" : "text-muted",
      )}
    >
      <span className={cn("rounded-full px-3.5 py-1 transition", active && "bg-brand-soft")}>
        <Icon className="size-5" strokeWidth={active ? 2.4 : 2} aria-hidden />
      </span>
      {label}
    </Link>
  );
}
