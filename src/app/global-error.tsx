"use client"; // Error boundaries must be Client Components

import { useEffect } from "react";

/**
 * The last resort, for an error in the root layout itself. It replaces the
 * whole document, so it cannot rely on the layout, the fonts or the
 * stylesheet: it brings its own <html> and uses inline styles in the brand
 * colours.
 */
export default function GlobalError({
  error,
  retry,
}: {
  error: unknown;
  retry: () => void;
}) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <html lang="en">
      <body
        style={{
          margin: 0,
          minHeight: "100vh",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          background: "#f7faf8",
          color: "#18181b",
          fontFamily: "system-ui, sans-serif",
        }}
      >
        <main
          style={{
            maxWidth: "28rem",
            margin: "1rem",
            padding: "2.5rem 2rem",
            textAlign: "center",
            background: "#fff",
            border: "1px solid #e4e4e7",
            borderTop: "6px solid #1d5d43",
            borderRadius: "0.75rem",
          }}
        >
          <p style={{ margin: 0, fontWeight: 600, color: "#1d5d43" }}>
            ClearPath Financial
          </p>
          <h1 style={{ margin: "1.5rem 0 0", fontSize: "1.25rem" }}>
            Something went wrong
          </h1>
          <p style={{ margin: "0.5rem 0 0", fontSize: "0.875rem", color: "#52525b" }}>
            The page could not be loaded. Trying again often works.
          </p>
          <button
            type="button"
            onClick={() => retry()}
            style={{
              marginTop: "1.5rem",
              padding: "0.5rem 0.75rem",
              fontSize: "0.875rem",
              fontWeight: 500,
              color: "#fff",
              background: "#1d5d43",
              border: 0,
              borderRadius: "0.375rem",
              cursor: "pointer",
            }}
          >
            Try again
          </button>
        </main>
      </body>
    </html>
  );
}
