import type { Metadata } from "next";
import { LoginForm } from "./login-form";

export const metadata: Metadata = { title: "Sign in · Carage" };

export default function LoginPage() {
  return (
    <main className="mx-auto flex w-full max-w-sm flex-1 flex-col justify-center gap-6 px-6 py-20">
      <header className="flex flex-col gap-1">
        <p className="text-sm font-medium uppercase tracking-widest text-zinc-500">Carage</p>
        <h1 className="text-2xl font-semibold tracking-tight">Sign in</h1>
        <p className="text-sm text-zinc-600 dark:text-zinc-400">
          Use the mobile number or email your manager added for you. We&apos;ll send a one-time code.
        </p>
      </header>
      <LoginForm />
    </main>
  );
}
