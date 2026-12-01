"use client"; // Error boundaries must be Client Components

import { ErrorPage } from "@/components/error-page";

/** Errors on signed-in pages. Rendered inside the app header. */
export default function Error(props: { error: unknown; retry: () => void }) {
  return <ErrorPage {...props} />;
}
