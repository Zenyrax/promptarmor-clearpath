"use client";

import { useEffect } from "react";
import Link from "next/link";
import {
  StatusPage,
  statusPrimaryAction,
  statusSecondaryAction,
} from "@/components/status-page";

/**
 * What an error boundary shows. The real error is logged, not displayed: in
 * production Next.js replaces server error messages with a reference code
 * (`digest`), which is shown so it can be matched to the server logs.
 */
export function ErrorPage({
  error,
  retry,
  standalone = false,
}: {
  error: unknown;
  retry: () => void;
  standalone?: boolean;
}) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  const digest =
    typeof error === "object" && error !== null && "digest" in error
      ? String((error as { digest?: unknown }).digest ?? "")
      : "";

  return (
    <StatusPage
      code="Error"
      title="Something went wrong"
      message="We couldn't load this page. It may be a temporary problem, so trying again often works."
      detail={digest ? `Reference: ${digest}` : undefined}
      standalone={standalone}
    >
      <button type="button" onClick={() => retry()} className={statusPrimaryAction}>
        Try again
      </button>
      <Link href="/reviews" className={statusSecondaryAction}>
        Back to requests
      </Link>
    </StatusPage>
  );
}
