"use client"; // Error boundaries must be Client Components

import { ErrorPage } from "@/components/error-page";

/** Errors outside the signed-in area, such as on the sign-in page. */
export default function Error(props: { error: unknown; retry: () => void }) {
  return <ErrorPage {...props} standalone />;
}
