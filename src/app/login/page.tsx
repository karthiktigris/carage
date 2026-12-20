import type { Metadata } from "next";
import { Logo } from "@/components/icons";
import { LoginForm } from "./login-form";

export const metadata: Metadata = { title: "Sign in · Carage" };

export default function LoginPage() {
  return (
    <main className="flex flex-1 items-center justify-center px-4 py-12">
      <div className="card flex w-full max-w-sm flex-col gap-6 p-6 sm:p-8">
        <header className="flex flex-col gap-3">
          <span className="w-fit rounded-xl bg-navy p-1">
            <Logo size={40} />
          </span>
          <div className="flex flex-col gap-1">
            <h1 className="text-2xl font-semibold">Sign in to Carage</h1>
            <p className="text-muted">
              Use the mobile number or email your manager added for you. We&apos;ll send a one-time code.
            </p>
          </div>
        </header>
        <LoginForm />
      </div>
    </main>
  );
}
