import type { Metadata } from "next";
import Link from "next/link";
import { StatusPage, statusPrimaryAction } from "@/components/status-page";

export const metadata: Metadata = { title: "Page not found" };

/** For addresses that match no page at all. Shown without the app header. */
export default function NotFound() {
  return (
    <StatusPage
      standalone
      code="404"
      title="Page not found"
      message="There is nothing at this address. The link may be out of date, or the address may have been mistyped."
    >
      <Link href="/reviews" className={statusPrimaryAction}>
        Go to requests
      </Link>
    </StatusPage>
  );
}
