import type { Metadata } from "next";
import { Suspense } from "react";
import { redirect } from "next/navigation";
import { Logo } from "@/components/logo";
import { getOptionalUser } from "@/lib/auth";
import { LoginForm } from "./login-form";

export const metadata: Metadata = { title: "Sign in" };

export default function LoginPage() {
  return (
    <main className="flex flex-1 items-center justify-center px-4 py-16">
      <div className="w-full max-w-sm">
        <div className="overflow-hidden rounded-xl border border-zinc-200 bg-white shadow-sm">
          <div className="h-1.5 bg-brand-700" />
          <div className="p-8">
            <Logo />
            <h1 className="mt-6 text-xl font-semibold tracking-tight">
              Marketing Compliance
            </h1>
            <p className="mt-1 text-sm text-zinc-600">
              Sign in to submit or review marketing materials.
            </p>
            <LoginForm />
          </div>
        </div>
        <p className="mt-4 text-center text-xs text-zinc-500">
          ClearPath Financial · Internal use only
        </p>
      </div>
      <Suspense fallback={null}>
        <RedirectIfSignedIn />
      </Suspense>
    </main>
  );
}

async function RedirectIfSignedIn() {
  if (await getOptionalUser()) redirect("/reviews");
  return null;
}
