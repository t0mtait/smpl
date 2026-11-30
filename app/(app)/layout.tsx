import Link from "next/link";
import { NavLinks } from "@/components/NavLinks";
import { BottomNav } from "@/components/BottomNav";
import { NavigationProvider } from "@/components/NavigationContext";
import { SignOutButton } from "@/components/SignOutButton";
import { SignOutIconButton } from "@/components/SignOutIconButton";
import { ThemeToggle } from "@/components/ThemeToggle";
import { UserAvatar } from "@/components/UserAvatar";
import { CurrencySync } from "@/components/CurrencySync";
import { CommandPalette } from "@/components/CommandPalette";
import { CommandPaletteTrigger, CommandPaletteIconButton } from "@/components/CommandPaletteTrigger";
import {
  IconArchive,
  IconBox,
  IconFlame,
  IconHeart,
  IconHouse,
  IconPlus,
  IconPencil,
  IconSparkles,
} from "@/components/icons";
import { requireUser } from "@/lib/auth";

export const dynamic = "force-dynamic";

// Icons are rendered here (server component) and passed as elements —
// component functions themselves cannot cross the client boundary.
const NAV = [
  { href: "/", label: "Dashboard", icon: <IconHouse width={17} height={17} /> },
  {
    href: "/items",
    label: "Inventory",
    icon: <IconBox width={17} height={17} />,
  },
  { href: "/purgatory", label: "Purgatory", icon: <IconFlame width={17} height={17} /> },
  { href: "/offloaded", label: "Offloaded", icon: <IconArchive width={17} height={17} /> },
  { href: "/wishlist", label: "Wishlist", icon: <IconHeart width={17} height={17} />, proOnly: true },
  { href: "/share", label: "Share", icon: <IconSparkles width={17} height={17} /> },
];

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  // Server-side gate: no account, no app. Every page in this group is
  // account-scoped, so this is the single choke point.
  const user = await requireUser();
  const accountName = user.name?.trim() || user.email;
  const isPro = user.plan === "premium";

  return (
    <NavigationProvider>
      <script
        dangerouslySetInnerHTML={{
          __html: `document.documentElement.dataset.currency = ${JSON.stringify(user.currency || "USD")};`,
        }}
      />
      <CurrencySync currency={user.currency || "USD"} />
      <CommandPalette />
      <div className="flex min-h-screen flex-col lg:flex-row">
      {/* ---------------- Sidebar (desktop) ---------------- */}
      <aside className="hidden w-64 shrink-0 border-r border-line bg-shell lg:sticky lg:top-0 lg:flex lg:h-screen lg:flex-col">
        <div className="flex items-center gap-3 px-6 pb-6 pt-7">
          <span className="display flex h-9 w-9 items-center justify-center rounded-xl bg-brand text-[19px] leading-none text-brand-fg">
            S
          </span>
          <div>
            <div className="display text-[19px] leading-none tracking-[-0.01em]">smpl.</div>
            <div className="mt-1.5 text-[10px] font-semibold uppercase tracking-[0.14em] text-muted">
              go_smpl
            </div>
          </div>
        </div>

        <div className="px-3 pb-3">
          <CommandPaletteTrigger />
        </div>

        <nav className="flex-1 space-y-0.5 px-3">
          {NAV.map((item) => (
            <div key={item.href}>
              <NavLinks
                href={item.href}
                label={item.label}
                icon={item.icon}
                badge={
                  item.proOnly && !isPro ? (
                    <span className="rounded bg-accent-soft px-1.5 py-0.5 text-[9px] font-bold text-accent">
                      PRO
                    </span>
                  ) : undefined
                }
              />
            </div>
          ))}
        </nav>

        {user.plan !== "premium" && (
          <div className="px-3 pb-2">
            <Link
              href="/account#subscription"
              className="flex items-center justify-between gap-2 rounded-xl border border-accent/25 bg-accent-soft/40 p-2.5 text-[12px] text-accent transition-all hover:bg-accent-soft hover:shadow-sm"
              title="Unlock premium features"
            >
              <div className="flex items-center gap-1.5 min-w-0">
                <IconSparkles width={13} height={13} className="shrink-0 text-accent" />
                <span className="truncate font-semibold text-accent">Upgrade to Pro</span>
              </div>
              <span className="shrink-0 text-[11px] font-medium text-ink-soft">$4.29/mo</span>
            </Link>
          </div>
        )}

        <div className="px-3 pb-2">
          <a
            href="mailto:mail@tomjt.com?subject=smpl.%20Feature%20Request"
            className="flex items-center gap-2 rounded-lg px-3 py-2 text-xs font-medium text-muted transition-colors hover:bg-paper hover:text-ink"
            title="Send a feature request or feedback"
          >
            <IconPencil width={14} height={14} className="shrink-0 text-muted" />
            <span>Feature Request</span>
          </a>
        </div>

        <div className="border-t border-line p-3">
          <Link
            href="/account"
            className="group mb-2 flex items-center gap-3 rounded-xl p-2 transition-colors hover:bg-paper"
            title="Account options"
          >
            <UserAvatar name={accountName} email={user.email} avatarPath={user.avatarPath} size={36} />
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5">
                <span className="truncate text-[13px] font-semibold text-ink group-hover:text-accent">
                  {accountName}
                </span>
                {user.plan === "premium" ? (
                  <span className="rounded bg-accent-soft px-1.5 py-0.2 text-[9px] font-bold uppercase tracking-wider text-accent">
                    PRO
                  </span>
                ) : (
                  <span className="rounded bg-wash px-1.5 py-0.2 text-[9px] font-medium uppercase tracking-wider text-muted">
                    FREE
                  </span>
                )}
              </div>
              <div className="truncate text-[11px] text-muted">{user.email}</div>
            </div>
          </Link>
          <ThemeToggle />
          <SignOutButton />
        </div>
      </aside>

      {/* ---------------- Mobile top bar ---------------- */}
      <header className="sticky top-0 z-30 flex items-center justify-between border-b border-line bg-shell/90 px-4 py-2.5 backdrop-blur lg:hidden">
        <Link href="/" className="flex items-center gap-2">
          <span className="display flex h-8 w-8 items-center justify-center rounded-lg bg-brand text-[17px] leading-none text-brand-fg">
            S
          </span>
          <span className="display text-[17px] leading-none tracking-[-0.01em]">smpl.</span>
        </Link>
        <div className="flex items-center gap-2">
          <CommandPaletteIconButton />
          <Link
            href="/account"
            className="flex items-center gap-2 rounded-lg py-1 px-1.5 transition-colors hover:bg-paper"
            title="Account options"
          >
            <span className="max-w-[8rem] truncate text-[13px] font-medium text-ink">{accountName}</span>
            {user.plan === "premium" && (
              <span className="rounded bg-accent-soft px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wider text-accent">
                PRO
              </span>
            )}
            <UserAvatar name={accountName} email={user.email} avatarPath={user.avatarPath} size={28} />
          </Link>
        </div>
      </header>

      {/* ---------------- Main ---------------- */}
      <main className="min-w-0 flex-1">
        <div className="mx-auto max-w-[1400px] px-4 py-8 pb-24 sm:px-6 lg:px-10 lg:py-12">{children}</div>
      </main>

      {/* ---------------- Mobile bottom nav ---------------- */}
      <BottomNav />
    </div>
  </NavigationProvider>
  );
}
