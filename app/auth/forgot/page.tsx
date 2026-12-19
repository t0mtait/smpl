import Link from "next/link";
import { redirect } from "next/navigation";
import { currentUser } from "@/lib/auth";
import { ThemeToggle } from "@/components/ThemeToggle";
import ForgotForm from "./ForgotForm";

export const dynamic = "force-dynamic";

export default async function ForgotPage() {
  const user = await currentUser();
  if (user) redirect("/");

  return (
    <div className="relative flex min-h-screen items-center justify-center bg-paper px-4 py-12">
      <div className="absolute right-4 top-4">
        <ThemeToggle variant="icon" />
      </div>
      <div className="w-full max-w-sm">
        <div className="mb-8 text-center">
          <span className="display mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-brand text-[24px] leading-none text-brand-fg">
            S
          </span>
          <h1 className="display mt-4 text-3xl">Forgot password</h1>
          <p className="mt-2 text-[14px] leading-relaxed text-muted">
            Enter the email on your account. We will send a reset link, or tell you how to sign in
            if the account has no password.
          </p>
        </div>
        <ForgotForm />
        <p className="mt-5 text-center text-[13px] text-muted">
          <Link href="/auth/login" className="font-medium text-ink hover:text-accent">
            Back to sign in
          </Link>
        </p>
      </div>
    </div>
  );
}
