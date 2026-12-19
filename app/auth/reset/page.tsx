import Link from "next/link";
import { redirect } from "next/navigation";
import { currentUser } from "@/lib/auth";
import { ThemeToggle } from "@/components/ThemeToggle";
import ResetForm from "./ResetForm";

export const dynamic = "force-dynamic";

export default async function ResetPage({
  searchParams,
}: {
  searchParams?: Promise<{ token?: string }>;
}) {
  const user = await currentUser();
  if (user) redirect("/");

  const token = (await searchParams)?.token ?? "";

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
          <h1 className="display mt-4 text-3xl">Choose a new password</h1>
          <p className="mt-2 text-[14px] leading-relaxed text-muted">
            This link works once. Other signed-in sessions for the account are signed out.
          </p>
        </div>
        {token ? (
          <ResetForm token={token} />
        ) : (
          <div className="card space-y-3 p-6 text-sm text-muted">
            <p>This reset link is missing. Request a new one.</p>
            <Link href="/auth/forgot" className="font-medium text-ink hover:text-accent">
              Forgot password
            </Link>
          </div>
        )}
      </div>
    </div>
  );
}
