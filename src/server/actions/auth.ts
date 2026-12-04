"use server";

import { redirect } from "next/navigation";
import { signIn, signOut } from "../auth";
import { refreshEverything } from "../result";

export type LoginState = { error?: string };

export async function login(_prev: LoginState, form: FormData): Promise<LoginState> {
  const password = String(form.get("password") ?? "");
  // Небольшая пауза — защита от перебора пароля.
  await new Promise((resolve) => setTimeout(resolve, 400));
  if (!(await signIn(password))) return { error: "Неверный пароль" };
  refreshEverything();
  const next = String(form.get("next") ?? "/");
  redirect(next.startsWith("/") && !next.startsWith("//") ? next : "/");
}

export async function logout() {
  await signOut();
  refreshEverything();
  redirect("/");
}
