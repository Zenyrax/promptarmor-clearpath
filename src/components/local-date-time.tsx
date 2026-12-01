"use client";

import { useSyncExternalStore } from "react";

const subscribe = () => () => {};

let localFormat: Intl.DateTimeFormat | undefined;
let localFormatWithZone: Intl.DateTimeFormat | undefined;

function formatLocal(iso: string) {
  // Undefined locale and time zone mean "whatever this browser is set to".
  localFormat ??= new Intl.DateTimeFormat(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
  });
  return localFormat.format(new Date(iso));
}

function formatLocalWithZone(iso: string) {
  localFormatWithZone ??= new Intl.DateTimeFormat(undefined, {
    dateStyle: "full",
    timeStyle: "long",
  });
  return localFormatWithZone.format(new Date(iso));
}

/**
 * Shows a moment in the browser's own time zone. `serverText` is what the
 * server rendered (see DateTime); the browser's own formatting takes over once
 * the page is interactive, which normally produces the same text.
 */
export function LocalDateTime({
  iso,
  serverText,
}: {
  iso: string;
  serverText: string;
}) {
  const text = useSyncExternalStore(
    subscribe,
    () => formatLocal(iso),
    () => serverText,
  );
  const title = useSyncExternalStore(
    subscribe,
    () => formatLocalWithZone(iso),
    () => undefined,
  );

  return (
    <time dateTime={iso} title={title}>
      {text}
    </time>
  );
}
