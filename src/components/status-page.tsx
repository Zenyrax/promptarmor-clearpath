import type { ReactNode } from "react";
import { Logo } from "@/components/logo";

/**
 * The shared layout for "not found" and "something went wrong" pages.
 * `standalone` is for when there is no app header around it: it centres the
 * message on the screen and adds the logo.
 */
export function StatusPage({
  code,
  title,
  message,
  detail,
  standalone = false,
  children,
}: {
  /** Shown small above the title, for example "404". */
  code: string;
  title: string;
  message: string;
  /** Optional small print, such as an error reference. */
  detail?: string;
  standalone?: boolean;
  /** The buttons or links offered as a way out. */
  children: ReactNode;
}) {
  const card = (
    <div className="mx-auto w-full max-w-md overflow-hidden rounded-xl border border-zinc-200 bg-white text-center shadow-sm">
      <div className="h-1.5 bg-brand-700" />
      <div className="px-8 py-10">
        {standalone && (
          <div className="mb-8 flex justify-center">
            <Logo />
          </div>
        )}
        <p className="text-sm font-semibold text-brand-700">{code}</p>
        <h1 className="mt-1 text-xl font-semibold tracking-tight">{title}</h1>
        <p className="mt-2 text-sm text-zinc-600">{message}</p>
        <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
          {children}
        </div>
        {detail && <p className="mt-6 text-xs text-zinc-500">{detail}</p>}
      </div>
    </div>
  );

  if (!standalone) return <div className="py-10">{card}</div>;
  return (
    <main className="flex flex-1 items-center justify-center px-4 py-16">
      {card}
    </main>
  );
}

export const statusPrimaryAction =
  "rounded-md bg-brand-700 px-3 py-2 text-sm font-medium text-white hover:bg-brand-800";
export const statusSecondaryAction =
  "rounded-md border border-zinc-300 bg-white px-3 py-2 text-sm font-medium hover:bg-brand-50";
