"use client";

import {
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";

/**
 * Open/closed state for a header popover. It closes on a click outside, on
 * Escape (returning focus to its button), and when the page is hidden by a
 * navigation, so coming back does not find a menu still hanging open.
 */
function usePopover() {
  const [open, setOpen] = useState(false);
  const container = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;

    function onPointerDown(event: PointerEvent) {
      if (!container.current?.contains(event.target as Node)) setOpen(false);
    }
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setOpen(false);
        button.current?.focus();
      }
    }
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  useLayoutEffect(() => {
    return () => setOpen(false);
  }, []);

  return { open, setOpen, container, button };
}

// On phones the panel spans the screen under the header; from tablet width up
// it hangs from the right edge of its button.
const panelClass =
  "z-30 rounded-lg border border-zinc-200 bg-white text-zinc-900 shadow-lg max-sm:fixed max-sm:inset-x-4 max-sm:top-16 sm:absolute sm:top-full sm:right-0 sm:mt-2";

/**
 * The bell in the header. Shows a red dot when there are unread
 * notifications; clicking it opens a panel with `children`, the list rendered
 * on the server.
 */
export function NotificationBell({
  unreadCount,
  children,
}: {
  unreadCount: number;
  children: ReactNode;
}) {
  const { open, setOpen, container, button } = usePopover();
  const panelId = useId();

  return (
    <div ref={container} className="relative">
      <button
        ref={button}
        type="button"
        onClick={() => setOpen(!open)}
        aria-expanded={open}
        aria-controls={panelId}
        aria-label={
          unreadCount > 0
            ? `Notifications, ${unreadCount} unread`
            : "Notifications"
        }
        className="relative flex size-9 items-center justify-center rounded-md text-brand-100 hover:bg-brand-700 hover:text-white"
      >
        <svg
          viewBox="0 0 24 24"
          aria-hidden="true"
          className="size-5"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d="M6 9a6 6 0 0 1 12 0c0 5 2 6.5 2 6.5H4S6 14 6 9Z" />
          <path d="M10 19a2 2 0 0 0 4 0" />
        </svg>
        {unreadCount > 0 && (
          <span
            aria-hidden="true"
            className="absolute top-1.5 right-1.5 size-2.5 rounded-full bg-red-500 ring-2 ring-brand-800"
          />
        )}
      </button>

      {open && (
        <div
          id={panelId}
          role="dialog"
          aria-label="Notifications"
          className={`${panelClass} sm:w-96`}
        >
          {children}
        </div>
      )}
    </div>
  );
}

/**
 * The signed-in user's name in the header. Clicking it opens a small menu
 * with their details and `children`, the sign-out button.
 */
export function ProfileMenu({
  name,
  email,
  role,
  children,
}: {
  name: string;
  email: string;
  role: string;
  children: ReactNode;
}) {
  const { open, setOpen, container, button } = usePopover();
  const panelId = useId();
  const initials = name
    .split(/\s+/)
    .map((part) => part[0])
    .slice(0, 2)
    .join("")
    .toUpperCase();

  return (
    <div ref={container} className="relative">
      <button
        ref={button}
        type="button"
        onClick={() => setOpen(!open)}
        aria-expanded={open}
        aria-controls={panelId}
        aria-label={`Account menu for ${name}`}
        className="flex h-9 items-center gap-2 rounded-md pr-1.5 pl-1 text-sm text-brand-50 hover:bg-brand-700 hover:text-white"
      >
        <span
          aria-hidden="true"
          className="flex size-7 items-center justify-center rounded-full bg-brand-600 text-xs font-semibold text-white"
        >
          {initials}
        </span>
        <span className="hidden sm:inline">{name}</span>
        <svg
          viewBox="0 0 16 16"
          aria-hidden="true"
          className={`size-3.5 transition-transform ${open ? "rotate-180" : ""}`}
          fill="none"
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d="m4 6 4 4 4-4" />
        </svg>
      </button>

      {open && (
        <div id={panelId} className={`${panelClass} sm:w-64`}>
          <div className="border-b border-zinc-100 px-4 py-3">
            <p className="text-sm font-medium wrap-anywhere">{name}</p>
            <p className="text-sm text-zinc-600 wrap-anywhere">{email}</p>
            <p className="mt-2">
              <span className="rounded-full bg-brand-100 px-2 py-0.5 text-xs font-medium text-brand-900">
                {role}
              </span>
            </p>
          </div>
          <div className="p-1">{children}</div>
        </div>
      )}
    </div>
  );
}
