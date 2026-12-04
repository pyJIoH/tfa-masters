import { revalidatePath } from "next/cache";
import { isAdmin } from "./auth";
import { UserError } from "./errors";

export type ActionResult<T = undefined> = { ok: true; data: T } | { ok: false; error: string };

export const ok = <T>(data: T): ActionResult<T> => ({ ok: true, data });
export const fail = <T = undefined>(error: string): ActionResult<T> => ({ ok: false, error });

export { UserError };

/** После любого изменения обновляем все страницы: таблицы, рейтинг и главная зависят от одних данных. */
export function refreshEverything() {
  revalidatePath("/", "layout");
}

async function run<T>(fn: () => Promise<T>): Promise<ActionResult<T>> {
  try {
    const data = await fn();
    refreshEverything();
    return ok(data);
  } catch (error) {
    if (error instanceof UserError) return fail(error.message);
    console.error(error);
    return fail("Что-то пошло не так. Попробуйте ещё раз.");
  }
}

/** Действие, доступное только организатору. */
export async function adminAction<T>(fn: () => Promise<T>): Promise<ActionResult<T>> {
  if (!(await isAdmin())) return fail("Это действие доступно только организатору. Войдите в режим организатора.");
  return run(fn);
}

/** Действие с собственной проверкой прав внутри. */
export async function guardedAction<T>(fn: () => Promise<T>): Promise<ActionResult<T>> {
  return run(fn);
}
