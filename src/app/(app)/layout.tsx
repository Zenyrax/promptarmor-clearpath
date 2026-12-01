import { Suspense } from "react";
import Link from "next/link";
import { Logo } from "@/components/logo";
import { NotificationBell, ProfileMenu } from "@/components/header-menus";
import { LogoutButton } from "@/components/logout-button";
import { NotificationList } from "@/components/notification-list";
import { OpenNotifications } from "@/components/open-notifications";
import { requireUser } from "@/lib/auth";
import { ROLE_LABELS } from "@/lib/labels";
import { listNotifications } from "@/lib/notifications";

export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <header className="bg-brand-800 text-white">
        <div className="mx-auto flex h-14 max-w-5xl items-center justify-between gap-3 px-4">
          <div className="flex min-w-0 flex-1 items-center gap-2 sm:gap-4">
            <Link
              href="/reviews"
              className="flex shrink-0 items-center rounded-md"
              aria-label="ClearPath Financial marketing compliance, home"
            >
              <Logo tone="onBrand" compactOnMobile />
            </Link>
            <Suspense fallback={null}>
              <MainNav />
            </Suspense>
          </div>
          <Suspense fallback={null}>
            <UserMenu />
          </Suspense>
        </div>
      </header>
      <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-8">
        <Suspense fallback={null}>
          <OpenNotifications />
        </Suspense>
        {children}
      </main>
    </>
  );
}

const navLinkClass =
  "shrink-0 rounded-md px-2 py-1 text-sm text-brand-100 hover:bg-brand-700 hover:text-white";

/** Page links, on the left beside the product name. */
async function MainNav() {
  const user = await requireUser();
  // On a phone the links do not all fit beside the bell and account menu, so
  // the row scrolls sideways instead of running under them.
  return (
    <nav
      aria-label="Main"
      className="flex min-w-0 items-center gap-1 overflow-x-auto whitespace-nowrap [scrollbar-width:none]"
    >
      <Link href="/reviews" className={navLinkClass}>
        Requests
      </Link>
      {user.role === "compliance" ? (
        // Compliance manages guidelines and templates on each product.
        <>
          <Link href="/products" className={navLinkClass}>
            Products
          </Link>
          <Link href="/metrics" className={navLinkClass}>
            Metrics
          </Link>
        </>
      ) : (
        <>
          <Link href="/guidelines" className={navLinkClass}>
            Guidelines
          </Link>
          <Link href="/templates" className={navLinkClass}>
            Templates
          </Link>
        </>
      )}
    </nav>
  );
}

/** On the right: the notification bell, then the account menu. */
async function UserMenu() {
  const user = await requireUser();
  const notifications = await listNotifications(user);
  const unreadCount = notifications.filter(
    (notification) => notification.status === "open",
  ).length;

  return (
    <div className="flex shrink-0 items-center gap-1">
      <NotificationBell unreadCount={unreadCount}>
        <NotificationList notifications={notifications} />
      </NotificationBell>
      <ProfileMenu
        name={user.name}
        email={user.email}
        role={ROLE_LABELS[user.role]}
      >
        <LogoutButton />
      </ProfileMenu>
    </div>
  );
}
