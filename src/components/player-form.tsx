"use client";

import { useActionState, useRef, useState } from "react";
import Link from "next/link";
import { Camera, Loader2, Trash2 } from "lucide-react";
import type { Player } from "@/db/schema";
import { cn, formatNtrp } from "@/lib/format";
import { NTRP_LEVELS } from "@/lib/labels";
import { savePlayer, type PlayerFormState } from "@/server/actions/players";
import { Avatar } from "./bits";
import { ErrorNote } from "./dialog";

const PHOTO_SIDE = 512;

/** Уменьшает фото до квадрата 512×512 прямо в браузере — в базу попадает лёгкий файл. */
async function shrinkPhoto(file: File): Promise<File> {
  const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  const side = Math.min(bitmap.width, bitmap.height);
  const canvas = document.createElement("canvas");
  canvas.width = PHOTO_SIDE;
  canvas.height = PHOTO_SIDE;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("canvas");
  ctx.drawImage(
    bitmap,
    (bitmap.width - side) / 2,
    (bitmap.height - side) / 2,
    side,
    side,
    0,
    0,
    PHOTO_SIDE,
    PHOTO_SIDE,
  );
  bitmap.close();
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.86));
  if (!blob) throw new Error("encode");
  return new File([blob], "photo.jpg", { type: "image/jpeg" });
}

function Segmented({
  name,
  options,
  defaultValue,
  required,
}: {
  name: string;
  options: { value: string; label: string }[];
  defaultValue?: string | null;
  required?: boolean;
}) {
  return (
    <div className="border-line bg-surface-2 flex gap-1 rounded-xl border p-1">
      {options.map((o) => (
        <label key={o.value} className="flex-1">
          <input
            type="radio"
            name={name}
            value={o.value}
            defaultChecked={defaultValue === o.value}
            required={required}
            className="peer sr-only"
          />
          <span className="text-muted peer-checked:bg-surface peer-checked:text-ink peer-checked:shadow-card peer-focus-visible:ring-brand flex min-h-9 items-center justify-center rounded-lg px-2 text-sm font-semibold transition peer-focus-visible:ring-2">
            {o.label}
          </span>
        </label>
      ))}
    </div>
  );
}

export function PlayerForm({ player }: { player?: Player }) {
  const [state, formAction, pending] = useActionState<PlayerFormState, FormData>(savePlayer, {});
  const fileRef = useRef<HTMLInputElement>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [removePhoto, setRemovePhoto] = useState(false);
  const [photoError, setPhotoError] = useState<string | null>(null);

  const onPick = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const input = event.currentTarget;
    const file = input.files?.[0];
    if (!file) return;
    setPhotoError(null);
    try {
      const small = await shrinkPhoto(file);
      // Подменяем выбранный файл уменьшенной копией — она и уйдёт на сервер вместе с формой.
      const transfer = new DataTransfer();
      transfer.items.add(small);
      input.files = transfer.files;
      setPreview((old) => {
        if (old) URL.revokeObjectURL(old);
        return URL.createObjectURL(small);
      });
      setRemovePhoto(false);
    } catch {
      input.value = "";
      setPhotoError("Не получилось обработать это фото. Попробуйте другой файл (JPEG или PNG).");
    }
  };

  const hasStoredPhoto = Boolean(player && player.photoVersion > 0) && !removePhoto;
  const showPhoto = preview !== null || hasStoredPhoto;

  return (
    <form action={formAction} className="card space-y-6 p-5 sm:p-7">
      {player && <input type="hidden" name="id" value={player.id} />}
      <input type="hidden" name="removePhoto" value={removePhoto ? "1" : "0"} />

      <div className="flex items-center gap-4">
        {preview ? (
          // eslint-disable-next-line @next/next/no-img-element -- локальный предпросмотр выбранного файла
          <img src={preview} alt="" className="size-20 rounded-full object-cover" />
        ) : hasStoredPhoto && player ? (
          <Avatar player={player} size="lg" className="size-20" />
        ) : (
          <span className="border-line text-muted grid size-20 place-items-center rounded-full border border-dashed">
            <Camera className="size-6" aria-hidden />
          </span>
        )}
        <div className="space-y-2">
          <div className="flex flex-wrap gap-2">
            <button type="button" className="btn btn-outline btn-sm" onClick={() => fileRef.current?.click()}>
              <Camera className="size-4" aria-hidden />
              {showPhoto ? "Заменить фото" : "Добавить фото"}
            </button>
            {showPhoto && (
              <button
                type="button"
                className="btn btn-ghost btn-sm text-muted"
                onClick={() => {
                  if (fileRef.current) fileRef.current.value = "";
                  setPreview(null);
                  setRemovePhoto(true);
                }}
              >
                <Trash2 className="size-4" aria-hidden />
                Убрать
              </button>
            )}
          </div>
          <p className="text-muted text-xs">Необязательно. Фото обрежется до квадрата.</p>
          <input
            ref={fileRef}
            type="file"
            name="photo"
            accept="image/jpeg,image/png,image/webp"
            className="sr-only"
            tabIndex={-1}
            onChange={onPick}
          />
        </div>
      </div>
      <ErrorNote>{photoError}</ErrorNote>

      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label className="label" htmlFor="firstName">
            Имя
          </label>
          <input
            id="firstName"
            name="firstName"
            className="field"
            required
            maxLength={40}
            defaultValue={player?.firstName}
            autoComplete="off"
          />
        </div>
        <div>
          <label className="label" htmlFor="lastName">
            Фамилия
          </label>
          <input
            id="lastName"
            name="lastName"
            className="field"
            maxLength={40}
            defaultValue={player?.lastName}
            autoComplete="off"
          />
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <span className="label">Пол</span>
          <Segmented
            name="gender"
            required
            defaultValue={player?.gender}
            options={[
              { value: "M", label: "Мужчина" },
              { value: "F", label: "Женщина" },
            ]}
          />
          <p className="hint">Нужен для мужского и женского зачёта.</p>
        </div>
        <div>
          <label className="label" htmlFor="ntrp">
            Уровень (NTRP)
          </label>
          <select id="ntrp" name="ntrp" className="field" required defaultValue={player ? String(player.ntrp) : ""}>
            <option value="" disabled>
              Выберите уровень
            </option>
            {NTRP_LEVELS.map((level) => (
              <option key={level} value={level}>
                {formatNtrp(level)}
              </option>
            ))}
          </select>
          <p className="hint">По уровню игроки распределяются по категориям турнира.</p>
        </div>
      </div>

      <details className="group" open={Boolean(player?.hand || player?.backhand || player?.telegram || player?.bio)}>
        <summary className="text-brand text-sm font-semibold select-none">Дополнительно: рука, бэкхенд, контакты</summary>
        <div className="mt-4 space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <span className="label">Игровая рука</span>
              <Segmented
                name="hand"
                defaultValue={player?.hand ?? ""}
                options={[
                  { value: "", label: "Не указано" },
                  { value: "R", label: "Правша" },
                  { value: "L", label: "Левша" },
                ]}
              />
            </div>
            <div>
              <span className="label">Бэкхенд</span>
              <Segmented
                name="backhand"
                defaultValue={player?.backhand ?? ""}
                options={[
                  { value: "", label: "Не указано" },
                  { value: "one", label: "Одноручный" },
                  { value: "two", label: "Двуручный" },
                ]}
              />
            </div>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="label" htmlFor="telegram">
                Telegram
              </label>
              <input
                id="telegram"
                name="telegram"
                className="field"
                placeholder="@username"
                maxLength={60}
                defaultValue={player?.telegram ? `@${player.telegram}` : ""}
                autoComplete="off"
              />
            </div>
            <div>
              <label className="label" htmlFor="joinedYear">
                В клубе с (год)
              </label>
              <input
                id="joinedYear"
                name="joinedYear"
                className="field"
                inputMode="numeric"
                pattern="[0-9]{4}"
                placeholder="2026"
                defaultValue={player?.joinedYear ?? ""}
              />
            </div>
          </div>
          <div>
            <label className="label" htmlFor="bio">
              О себе
            </label>
            <textarea
              id="bio"
              name="bio"
              rows={3}
              className="field"
              maxLength={600}
              placeholder="Любимый удар, сколько лет играет, что угодно"
              defaultValue={player?.bio ?? ""}
            />
          </div>
        </div>
      </details>

      <ErrorNote>{state.error}</ErrorNote>

      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <Link href={player ? `/players/${player.id}` : "/players"} className="btn btn-ghost">
          Отмена
        </Link>
        <button type="submit" className={cn("btn btn-primary sm:min-w-40")} disabled={pending}>
          {pending && <Loader2 className="size-4 animate-spin" aria-hidden />}
          {player ? "Сохранить" : "Добавить игрока"}
        </button>
      </div>
    </form>
  );
}
