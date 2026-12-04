"use client";

import { useActionState } from "react";
import { Loader2 } from "lucide-react";
import { login, type LoginState } from "@/server/actions/auth";
import { ErrorNote } from "./dialog";

export function LoginForm({ next }: { next: string }) {
  const [state, action, pending] = useActionState<LoginState, FormData>(login, {});
  return (
    <form action={action} className="card space-y-4 p-5">
      <input type="hidden" name="next" value={next} />
      <div>
        <label className="label" htmlFor="password">
          Пароль
        </label>
        <input
          id="password"
          name="password"
          type="password"
          className="field"
          autoComplete="current-password"
          required
          autoFocus
        />
      </div>
      <ErrorNote>{state.error}</ErrorNote>
      <button type="submit" className="btn btn-primary w-full" disabled={pending}>
        {pending && <Loader2 className="size-4 animate-spin" aria-hidden />}
        Войти
      </button>
    </form>
  );
}
