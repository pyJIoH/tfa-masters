import { Suspense } from "react";
import type { Metadata } from "next";
import { LoginForm } from "@/components/login-form";

export const metadata: Metadata = { title: "Вход для организатора" };

export default function LoginPage({ searchParams }: PageProps<"/login">) {
  return (
    <div className="mx-auto max-w-sm pt-6 sm:pt-12">
      <h1 className="page-title">Режим организатора</h1>
      <p className="text-muted mt-2 mb-6 text-sm leading-relaxed">
        Организатор добавляет игроков, создаёт турниры и проводит жеребьёвку. Смотреть результаты можно без входа.
      </p>
      <Suspense fallback={<div className="skeleton h-40" />}>
        {searchParams.then((sp) => (
          <LoginForm next={typeof sp.next === "string" ? sp.next : "/"} />
        ))}
      </Suspense>
    </div>
  );
}
