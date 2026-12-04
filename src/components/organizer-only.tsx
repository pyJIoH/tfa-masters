import type { ReactNode } from "react";
import Link from "next/link";
import { Lock } from "lucide-react";
import { getAccess } from "@/server/auth";
import { EmptyState } from "./bits";

/** Показывает содержимое только организатору; остальным — приглашение войти. */
export async function OrganizerOnly({ children, next }: { children: ReactNode; next: string }) {
  const access = await getAccess();
  if (access.admin) return <>{children}</>;
  return (
    <EmptyState
      icon={<Lock className="size-6" aria-hidden />}
      title="Только для организатора"
      text="Чтобы добавлять и изменять данные, войдите в режим организатора."
      action={
        <Link href={`/login?next=${encodeURIComponent(next)}`} className="btn btn-primary">
          Войти
        </Link>
      }
    />
  );
}
