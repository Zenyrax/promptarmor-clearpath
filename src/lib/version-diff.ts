import { diffArrays } from "diff";

// What changed between two versions of an asset, for reviewers checking a
// resubmission: the copy word by word, and the files by identity.

/**
 * Splits text into words and the spaces between them. A "word" is everything
 * between spaces, so "5.99%" or "ClearPath's" is compared as a whole rather
 * than split at its punctuation.
 */
function tokenize(text: string) {
  return text.split(/(\s+)/).filter((token) => token !== "");
}

export type CopyPart = {
  text: string;
  kind: "same" | "added" | "removed";
};

function countWords(text: string) {
  return text.split(/\s+/).filter(Boolean).length;
}

/** Text with no letters or digits, short enough to be a separator. */
const SEPARATOR = /^[^\p{L}\p{N}]{1,3}$/u;

/**
 * A word-level diff interleaves single words ("the" out, "purchases" in, "for"
 * out...), which is hard to read when a phrase is rewritten. This joins each
 * run of changes, with the spaces and punctuation between them, into one removed phrase
 * followed by one added phrase.
 */
function groupChanges(raw: CopyPart[]): CopyPart[] {
  const grouped: CopyPart[] = [];
  let i = 0;
  while (i < raw.length) {
    if (raw[i].kind === "same") {
      grouped.push(raw[i]);
      i += 1;
      continue;
    }
    let removed = "";
    let added = "";
    while (i < raw.length) {
      const part = raw[i];
      // Spaces or punctuation between two changes belong to the run.
      const separatorInsideRun =
        part.kind === "same" &&
        SEPARATOR.test(part.text) &&
        raw[i + 1] !== undefined &&
        raw[i + 1].kind !== "same";
      if (part.kind === "removed") removed += part.text;
      else if (part.kind === "added") added += part.text;
      else if (separatorInsideRun) {
        removed += part.text;
        added += part.text;
      } else break;
      i += 1;
    }
    const tidy = (text: string) => text.trim().replace(/ {2,}/g, " ");
    // Only spacing changed (say, a line break): show the new spacing as is.
    if (!tidy(removed) && !tidy(added)) {
      grouped.push({ kind: "same", text: added });
      continue;
    }
    // Keep the spacing around the run that trimming takes off.
    const edge = (pattern: RegExp) =>
      added.match(pattern)?.[0] ?? removed.match(pattern)?.[0] ?? "";
    const leading = edge(/^\s+/);
    const trailing = edge(/\s+$/);
    const previous = grouped[grouped.length - 1];
    if (leading && previous && !/\s$/.test(previous.text)) {
      grouped.push({ kind: "same", text: leading });
    }
    if (tidy(removed)) grouped.push({ kind: "removed", text: tidy(removed) });
    if (tidy(removed) && tidy(added)) grouped.push({ kind: "same", text: " " });
    if (tidy(added)) grouped.push({ kind: "added", text: tidy(added) });
    if (trailing && raw[i] && !/^\s/.test(raw[i].text)) {
      grouped.push({ kind: "same", text: trailing });
    }
  }
  return grouped;
}

/**
 * How long a comparison may take. The diff's cost grows with the square of
 * the copy's length when two versions share little, and it runs while the
 * page renders, so it must never hold up the server for long.
 */
const DIFF_TIME_LIMIT_MS = 100;

/** The newer copy with the older copy's removed words kept in place. */
export function diffCopy(older: string, newer: string) {
  const changes = diffArrays(tokenize(older), tokenize(newer), {
    timeout: DIFF_TIME_LIMIT_MS,
  });
  // Too different to compare word by word in time: show it as rewritten.
  const rewritten = changes === undefined;
  const raw: CopyPart[] = rewritten
    ? [
        { text: older, kind: "removed" as const },
        { text: newer, kind: "added" as const },
      ].filter((part) => part.text !== "")
    : changes.map((change) => ({
        text: change.value.join(""),
        kind: change.added ? "added" : change.removed ? "removed" : "same",
      }));
  const wordsIn = (kind: CopyPart["kind"]) =>
    raw
      .filter((part) => part.kind === kind)
      .reduce((total, part) => total + countWords(part.text), 0);
  return {
    // A rewrite is shown as the whole old copy, then the whole new copy.
    parts: rewritten
      ? raw.flatMap((part, index) =>
          index > 0 ? [{ text: "\n\n", kind: "same" as const }, part] : [part],
        )
      : groupChanges(raw),
    addedWords: wordsIn("added"),
    removedWords: wordsIn("removed"),
    changed: older !== newer,
    rewritten,
  };
}

type FileRef = { r2Key: string; filename: string; sizeBytes: number };

export type FileChange = {
  filename: string;
  /**
   * "kept": the same stored file. "updated": a different file under the same
   * name, which is how a revised image usually arrives.
   */
  kind: "kept" | "added" | "removed" | "updated";
};

/**
 * Files are the same when they are the same stored object: a file kept on
 * resubmission keeps its storage key, while a re-upload gets a new one. A
 * removed file and a new one with the same name are paired up as "updated",
 * one for one; any left over are plain removals or additions.
 */
export function diffFiles(older: FileRef[], newer: FileRef[]): FileChange[] {
  const olderKeys = new Set(older.map((file) => file.r2Key));
  const newerKeys = new Set(newer.map((file) => file.r2Key));

  // How many removed files of each name are still free to pair with.
  const unpairedRemovals = new Map<string, number>();
  for (const file of older) {
    if (newerKeys.has(file.r2Key)) continue;
    unpairedRemovals.set(
      file.filename,
      (unpairedRemovals.get(file.filename) ?? 0) + 1,
    );
  }

  const changes: FileChange[] = newer.map((file) => {
    if (olderKeys.has(file.r2Key)) {
      return { filename: file.filename, kind: "kept" };
    }
    const free = unpairedRemovals.get(file.filename) ?? 0;
    if (free > 0) {
      unpairedRemovals.set(file.filename, free - 1);
      return { filename: file.filename, kind: "updated" };
    }
    return { filename: file.filename, kind: "added" };
  });
  for (const [filename, count] of unpairedRemovals) {
    for (let i = 0; i < count; i += 1) {
      changes.push({ filename, kind: "removed" });
    }
  }
  return changes;
}
