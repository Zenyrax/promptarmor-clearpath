"use client";

import { useState } from "react";

export function LoginForm() {
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  // React resets a form to its default values once its action finishes.
  // Remembering the email as the default keeps it filled in after a failed
  // attempt, while leaving the field uncontrolled so browser autofill works.
  const [lastEmail, setLastEmail] = useState("");

  // A form action rather than onSubmit: if the form is submitted before the
  // page's JavaScript is ready, React holds the submission and runs it once
  // it is. A plain onSubmit form would instead do a native GET and put the
  // password in the URL.
  async function submit(form: FormData) {
    const email = String(form.get("email") ?? "");
    setLastEmail(email);
    setError(null);
    setPending(true);

    try {
      const response = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email,
          password: form.get("password"),
        }),
      });

      if (response.ok) {
        // Full reload so the app starts clean for the new session.
        // eslint-disable-next-line @next/next/no-location-assign-relative-destination -- deliberate full reload on a session change
        window.location.href = "/reviews";
        return;
      }
      const body = await response.json().catch(() => null);
      setError(body?.error ?? "Could not sign in. Try again.");
    } catch {
      setError("Could not reach the server. Try again.");
    }
    setPending(false);
  }

  const inputClass =
    "mt-1 block w-full rounded-md border border-zinc-300 bg-white px-3 py-2 text-sm shadow-xs outline-none focus:border-brand-600 focus:ring-1 focus:ring-brand-600";

  return (
    <form action={submit} className="mt-6 space-y-4">
      <div>
        <label htmlFor="email" className="text-sm font-medium">
          Email
        </label>
        <input
          id="email"
          name="email"
          type="email"
          autoComplete="username"
          defaultValue={lastEmail}
          required
          className={inputClass}
        />
      </div>
      <div>
        <label htmlFor="password" className="text-sm font-medium">
          Password
        </label>
        <input
          id="password"
          name="password"
          type="password"
          autoComplete="current-password"
          required
          className={inputClass}
        />
      </div>

      {error && (
        <p role="alert" className="text-sm text-red-700">
          {error}
        </p>
      )}

      <button
        type="submit"
        disabled={pending}
        className="w-full rounded-md bg-brand-700 px-3 py-2 text-sm font-medium text-white hover:bg-brand-800 disabled:opacity-50"
      >
        {pending ? "Signing in…" : "Sign in"}
      </button>
    </form>
  );
}
