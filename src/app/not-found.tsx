import Link from "next/link";
import { BallMark } from "@/components/site-chrome";

export default function NotFound() {
  return (
    <div className="flex flex-col items-center py-20 text-center">
      <BallMark className="size-16" />
      <h1 className="page-title mt-6">Аут!</h1>
      <p className="text-muted mt-2 max-w-sm text-sm leading-relaxed">
        Такой страницы нет. Возможно, турнир или игрока удалили, или в ссылке опечатка.
      </p>
      <Link href="/" className="btn btn-primary mt-6">
        На главную
      </Link>
    </div>
  );
}
