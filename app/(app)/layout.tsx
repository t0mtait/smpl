import GuestWishlistSync from "@/components/GuestWishlistSync";
import Link from "next/link";
import { NavLinks } from "@/components/NavLinks";
import { BottomNav } from "@/components/BottomNav";
import { NavigationProvider } from "@/components/NavigationContext";
import { ThemeToggle } from "@/components/ThemeToggle";
import { UserAvatar } from "@/components/UserAvatar";
import { CategoryIconsProvider } from "@/components/CategoryIcons";
import { listCategoryIcons } from "@/lib/db";
import { CurrencySync } from "@/components/CurrencySync";
import { TimezoneProvider } from "@/components/TimezoneProvider";
import { TimezoneSync } from "@/components/TimezoneSync";
import { CommandPaletteHost } from "@/components/CommandPaletteHost";
import { TopNavbar } from "@/components/TopNavbar";
import {
  IconBox,
  IconFlame,
  IconHeart,
  IconHouse,
  IconSparkles,
} from "@/components/icons";
import { requireUser } from "@/lib/auth";
import { isBillingEnabled } from "@/lib/billing";
import { Snowfall } from "@/components/Snowfall";
import { UndoToastProvider } from "@/components/UndoToast";
import { WelcomeModal } from "@/components/WelcomeModal";
import { WritesProvider } from "@/components/WritesProvider";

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
  { href: "/wishlist", label: "Wishlist", icon: <IconHeart width={17} height={17} /> },
];

/** A new value each time the server renders the layout. */
const renderStamp = () => Date.now();

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  // Server-side gate: no account, no app. Every page in this group is
  // account-scoped, so this is the single choke point.
  const user = await requireUser();
  const billingEnabled = isBillingEnabled();
  const accountName = user.name?.trim() || user.email.split("@")[0] || "User";
  const possessiveName = `${accountName}'${accountName.toLowerCase().endsWith("s") ? "" : "s"}`;
  return (
    <TimezoneProvider timezone={user.timezone}>
    <WritesProvider>
    <NavigationProvider>
    <CategoryIconsProvider initial={listCategoryIcons(user.id)}>
      <UndoToastProvider>
      <script
        dangerouslySetInnerHTML={{
          __html: `document.documentElement.dataset.currency = ${JSON.stringify(user.currency || "USD")};`,
        }}
      />
      <CurrencySync currency={user.currency || "USD"} />
      <TimezoneSync saved={user.timezone} />
      <Snowfall />
      <CommandPaletteHost key={user.id} renderedAt={renderStamp()} />
      <GuestWishlistSync />
      <WelcomeModal />
      <div className="flex min-h-screen flex-col lg:flex-row">
      {/* ---------------- Sidebar (desktop) ---------------- */}
      <aside className="hidden w-64 shrink-0 border-r border-line bg-shell lg:sticky lg:top-0 lg:flex lg:h-screen lg:flex-col lg:overflow-y-auto">
        <div className="flex items-center gap-3 px-6 pb-6 pt-7">
          <span className="display flex h-9 w-9 items-center justify-center rounded-xl bg-brand text-[19px] leading-none text-brand-fg">
            S
          </span>
          <div>
            <div className="display text-[19px] leading-none tracking-[-0.01em]">smpl.</div>
            <div className="mt-1.5 text-[10px] font-semibold uppercase tracking-[0.14em] text-muted">
              calm inventory
            </div>
          </div>
        </div>

        <nav className="flex-1 space-y-0.5 px-3">
          {NAV.map((item) => (
            <div key={item.href}>
              <NavLinks
                href={item.href}
                label={item.label}
                icon={item.icon}
              />
            </div>
          ))}
        </nav>

        {user.plan !== "premium" && (
          <div className="px-3 pb-2">
            <Link
              href="/account#subscription"
              className="flex items-center justify-between gap-2 min-h-[80px] rounded-xl border border-accent/25 bg-accent-soft/40 p-2.5 text-[12px] text-accent transition-all hover:bg-accent-soft hover:shadow-sm"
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

        <div className="border-t border-line p-3 space-y-1">
          <ThemeToggle />
          <Link
            href="/account"
            className="group flex items-center justify-between gap-2 min-h-[92px] rounded-lg px-2.5 py-2 transition-colors hover:bg-paper"
            title="Account options"
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <UserAvatar name={accountName} email={user.email} avatarPath={user.avatarPath} size={30} />
              <span className="truncate text-sm font-medium text-ink group-hover:text-accent transition-colors">
                {accountName}
              </span>
            </div>
            {!billingEnabled ? null : user.plan === "premium" ? (
              <span className="shrink-0 rounded bg-accent-soft px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wider text-accent">
                PRO
              </span>
            ) : (
              <span className="shrink-0 rounded bg-wash px-1.5 py-0.5 text-[9px] font-medium uppercase tracking-wider text-muted">
                FREE
              </span>
            )}
          </Link>
        </div>
      </aside>

      {/* ---------------- Right Column: Top Navbar + Main ---------------- */}
      <div className="min-w-0 flex-1 flex flex-col">
        <TopNavbar
          possessiveName={possessiveName}
          accountName={accountName}
          email={user.email}
          avatarPath={user.avatarPath}
          plan={user.plan}
          billingEnabled={billingEnabled}
        />

        <main className="min-w-0 flex-1">
          <div className="mx-auto max-w-[1400px] px-4 pb-[calc(var(--tab-bar)+1.5rem)] pt-2 sm:px-6 sm:pt-4 lg:px-8 lg:py-5">{children}</div>
        </main>
      </div>

      {/* ---------------- Mobile bottom nav ---------------- */}
      <BottomNav />
    </div>
      </UndoToastProvider>
    </CategoryIconsProvider>
  </NavigationProvider>
    </WritesProvider>
    </TimezoneProvider>
  );
}
