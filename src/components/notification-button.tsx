"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

/** Acknowledges ("Dismiss") or deletes one of the user's notifications. */
export function NotificationButton({
  id,
  status,
  label,
  pendingLabel,
  describedBy,
  icon,
}: {
  id: string;
  status: "acknowledged" | "deleted";
  label: string;
  pendingLabel: string;
  /** The notification's heading, for screen readers. */
  describedBy: string;
  /** Show this icon instead of the label text. The label is still announced. */
  icon?: "trash";
}) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [failed, setFailed] = useState(false);

  async function update() {
    setPending(true);
    setFailed(false);
    try {
      const response = await fetch(`/api/notifications/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status }),
      });
      // 404 means it is already gone (dismissed in another tab): just refresh.
      if (!response.ok && response.status !== 404) {
        setFailed(true);
        return;
      }
      router.refresh();
    } catch {
      setFailed(true);
    } finally {
      setPending(false);
    }
  }

  return (
    // A form action, so a click made before the page is interactive is not lost.
    <form action={update} className="shrink-0">
      {icon === "trash" ? (
        <button
          type="submit"
          disabled={pending}
          aria-label={`${failed ? `${label} failed, try again` : label}: ${describedBy}`}
          title={pending ? pendingLabel : failed ? "Try again" : label}
          className={`flex size-8 items-center justify-center rounded-md hover:bg-red-50 hover:text-red-700 disabled:opacity-50 ${
            failed ? "text-red-700" : "text-zinc-500"
          }`}
        >
          <svg
            viewBox="0 0 24 24"
            aria-hidden="true"
            className="size-4"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="M4 7h16" />
            <path d="M9 7V5a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2" />
            <path d="M6.5 7l.8 11.2a2 2 0 0 0 2 1.8h5.4a2 2 0 0 0 2-1.8L17.5 7" />
            <path d="M10 11v5M14 11v5" />
          </svg>
        </button>
      ) : (
        <button
          type="submit"
          disabled={pending}
          aria-label={`${label}: ${describedBy}`}
          className="rounded-md px-2 py-1 text-sm text-zinc-600 hover:bg-zinc-100 hover:text-zinc-900 disabled:opacity-50"
        >
          {pending ? pendingLabel : failed ? "Try again" : label}
        </button>
      )}
    </form>
  );
}
