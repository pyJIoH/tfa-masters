import { io } from "next/cache";
import { todayISO } from "@/lib/format";

/**
 * Сегодняшняя дата (YYYY-MM-DD) по часам сервера.
 * `io()` гарантирует, что дата читается во время запроса, а не попадает в заранее отрисованную оболочку.
 */
export async function today(): Promise<string> {
  await io();
  return todayISO();
}
