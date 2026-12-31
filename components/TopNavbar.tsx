"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { UserAvatar } from "@/components/UserAvatar";
import { CommandPaletteIconButton } from "@/components/CommandPaletteTrigger";
import { ThemeToggle } from "@/components/ThemeToggle";
import { HEADER_ACTIONS_ID, HEADER_ICON } from "@/components/phone";
import { openCommandPalette } from "@/components/CommandPaletteTrigger";
import {
  IconArchive,
  IconArrowLeft,
  IconBox,
  IconFlame,
  IconHeart,
  IconHouse,
  IconPerson,
  IconSearch,
  IconSparkles,
  IconTag,
} from "@/components/icons";

interface TopNavbarProps {
  possessiveName: string;
  accountName: string;
  email: string;
  avatarPath?: string | null;
  plan: string;
  billingEnabled: boolean;
}

function resolveViewMeta(pathname: string, possessiveName: string) {
  if (pathname === "/") {
    return {
      title: `${possessiveName} stuff, at a glance.`,
      icon: <IconHouse width={16} height={16} />,
      badgeClass: "bg-wash text-ink-soft",
    };
  }
  if (pathname === "/items" || pathname.startsWith("/items/")) {
    const title =
      pathname === "/items"
        ? "Everything you own"
        : pathname === "/items/new"
        ? "Add an item"
        : pathname.endsWith("/edit")
        ? "Edit item"
        : "Item details";
    return {
      title,
      icon: <IconBox width={16} height={16} />,
      badgeClass: "bg-wash text-ink-soft",
    };
  }
  if (pathname === "/purgatory") {
    return {
      title: "Staged for offloading",
      icon: <IconFlame width={16} height={16} />,
      badgeClass: "bg-clay-soft text-clay",
    };
  }
  if (pathname === "/offloaded") {
    return {
      title: "Past possessions",
      icon: <IconArchive width={16} height={16} />,
      badgeClass: "bg-wash text-ink-soft",
    };
  }
  if (pathname === "/wishlist") {
    return {
      title: "Wishlist",
      icon: <IconHeart width={16} height={16} />,
      badgeClass: "bg-accent-soft text-accent",
    };
  }
  if (pathname === "/share") {
    return {
      title: "Share",
      icon: <IconSparkles width={16} height={16} />,
      badgeClass: "bg-accent-soft text-accent",
    };
  }
  if (pathname === "/account") {
    return {
      title: "Account options",
      icon: <IconTag width={16} height={16} />,
      badgeClass: "bg-wash text-ink-soft",
    };
  }
  return {
    title: "smpl.",
    icon: null,
    badgeClass: "bg-wash text-ink-soft",
  };
}

/** The phone header's short titles, as in the iPhone app, and where Back goes. */
function phoneView(pathname: string): { title: string; back?: string; search?: boolean } {
  switch (pathname) {
    case "/":
      return { title: "Dashboard", search: true };
    case "/items":
      return { title: "Inventory" };
    case "/items/new":
      return { title: "Add an item", back: "/items" };
    case "/purgatory":
      return { title: "Purgatory" };
    case "/wishlist":
      return { title: "Wishlist" };
    case "/offloaded":
      return { title: "Offloaded", back: "/account" };
    case "/share":
      return { title: "Share", back: "/account" };
    case "/account":
      return { title: "Profile", back: "/", search: true };
  }
  if (pathname.startsWith("/items/")) return { title: pathname.endsWith("/edit") ? "Edit item" : "Item", search: true };
  return { title: "smpl." };
}

/** Phones: Profile or Back, a centred title, and the page's own buttons. */
function PhoneHeader({ pathname }: { pathname: string }) {
  const { title, back, search } = phoneView(pathname);
  return (
    <header className="sticky top-0 z-30 bg-paper pt-[env(safe-area-inset-top)] sm:hidden">
      <div className="grid h-14 grid-cols-[1fr_auto_1fr] items-center px-1.5">
        <Link href={back ?? "/account"} aria-label={back ? "Back" : "Profile"} className={HEADER_ICON}>
          {back ? <IconArrowLeft width={22} height={22} /> : <IconPerson width={24} height={24} />}
        </Link>
        <h1 className="display text-xl">{title}</h1>
        <div className="flex justify-self-end">
          {search ? (
            <button type="button" onClick={openCommandPalette} aria-label="Search" className={HEADER_ICON}>
              <IconSearch width={22} height={22} />
            </button>
          ) : null}
          <div id={HEADER_ACTIONS_ID} className="flex" />
        </div>
      </div>
    </header>
  );
}

export function TopNavbar({
  possessiveName,
  accountName,
  email,
  avatarPath,
  plan,
  billingEnabled,
}: TopNavbarProps) {
  const pathname = usePathname();
  const { title, icon, badgeClass } = resolveViewMeta(pathname, possessiveName);

  return (
    <>
    <PhoneHeader pathname={pathname} />
    <header className="relative hidden sm:block">
      <div className="mx-auto flex max-w-[1400px] items-center justify-between gap-3 px-4 py-2 sm:px-6 lg:px-8">
        {/* Left: Mobile brand mark + View icon & title */}
        <div className="flex items-center gap-2.5 min-w-0">
          <Link href="/" className="flex items-center gap-2 shrink-0 lg:hidden">
            <span className="display flex h-8 w-8 items-center justify-center rounded-lg bg-brand text-[17px] leading-none text-brand-fg">
              S
            </span>
          </Link>
          {icon && (
            <span
              className={`hidden sm:flex h-7 w-7 shrink-0 items-center justify-center rounded-lg ${badgeClass}`}
            >
              {icon}
            </span>
          )}
          <h1 className="display truncate pb-0.5 text-lg leading-[1.2] tracking-[-0.02em] sm:text-xl lg:text-2xl text-ink">
            {title}
          </h1>
        </div>

        {/* Right: theme, search and account (the sidebar carries these on desktop) */}
        <div className="flex items-center gap-3 sm:gap-4 shrink-0">
          <div className="flex items-center gap-1 lg:hidden">
            <ThemeToggle variant="icon" />
            <CommandPaletteIconButton />
          </div>

          {/* User PFP & Username (mobile/tablet only; desktop shows in sidebar) */}
          <Link
            href="/account"
            className="lg:hidden group flex items-center gap-2 rounded-xl py-1 px-1.5 transition-colors hover:bg-paper"
            title="Account options"
          >
            <UserAvatar name={accountName} email={email} avatarPath={avatarPath} size={32} />
            <div className="hidden sm:flex items-center gap-1.5 min-w-0">
              <span className="max-w-[9rem] truncate text-[13px] font-semibold text-ink group-hover:text-accent transition-colors">
                {accountName}
              </span>
              {!billingEnabled ? null : plan === "premium" ? (
                <span className="rounded bg-accent-soft px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wider text-accent">
                  PRO
                </span>
              ) : (
                <span className="rounded bg-wash px-1.5 py-0.5 text-[9px] font-medium uppercase tracking-wider text-muted">
                  FREE
                </span>
              )}
            </div>
          </Link>
        </div>
      </div>
    </header>
    </>
  );
}
