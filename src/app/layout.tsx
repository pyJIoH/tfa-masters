import type { Metadata, Viewport } from "next";
import { Manrope, Unbounded } from "next/font/google";
import { SiteFooter, SiteHeader, MobileTabBar } from "@/components/site-chrome";
import { CLUB_NAME, CLUB_SHORT } from "@/lib/labels";
import "./globals.css";

const manrope = Manrope({
  variable: "--font-manrope",
  subsets: ["latin", "cyrillic"],
  display: "swap",
});

const unbounded = Unbounded({
  variable: "--font-unbounded",
  subsets: ["latin", "cyrillic"],
  weight: ["500", "600", "700"],
  display: "swap",
});

export const metadata: Metadata = {
  title: {
    default: `${CLUB_SHORT} — ${CLUB_NAME}`,
    template: `%s · ${CLUB_SHORT}`,
  },
  description: "Турниры, результаты и рейтинг теннисного клуба друзей Tennis Friends Association.",
  applicationName: CLUB_SHORT,
  appleWebApp: { capable: true, title: CLUB_SHORT, statusBarStyle: "black-translucent" },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f2f4ee" },
    { media: "(prefers-color-scheme: dark)", color: "#09110d" },
  ],
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="ru" className={`${manrope.variable} ${unbounded.variable} h-full antialiased`}>
      <body className="flex min-h-dvh flex-col">
        <SiteHeader />
        <main className="mx-auto w-full max-w-6xl flex-1 px-4 pt-5 pb-28 sm:px-6 sm:pt-8 md:pb-16">{children}</main>
        <SiteFooter />
        <MobileTabBar />
      </body>
    </html>
  );
}
