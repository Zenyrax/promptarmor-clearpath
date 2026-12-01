import Link from "next/link";
import { StatusPage, statusPrimaryAction } from "@/components/status-page";

/**
 * For a request (or other record) that does not exist or that this user is
 * not allowed to see. The two cases are deliberately worded the same, so the
 * page does not reveal that someone else's request or draft exists.
 */
export default function NotFound() {
  return (
    <StatusPage
      code="404"
      title="We couldn't find that"
      message="It may have been removed, or you may not have access to it."
    >
      <Link href="/reviews" className={statusPrimaryAction}>
        Back to requests
      </Link>
    </StatusPage>
  );
}
