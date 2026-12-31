"use client";

import Link from "next/link";
import { useActiveNav } from "@/components/NavigationContext";
import {
  IconArchive,
  IconBox,
  IconFlame,
  IconHeart,
  IconHouse,
} from "@/components/icons";

/** The iPhone app's tabs, and the dashboard. Phones reach Offloaded from Profile, as the app does. */
const NAV_ITEMS = [
  { href: "/", label: "Dashboard", Icon: IconHouse },
  { href: "/wishlist", label: "Wishlist", Icon: IconHeart },
  { href: "/items", label: "Inventory", Icon: IconBox },
  { href: "/purgatory", label: "Purgatory", Icon: IconFlame },
  { href: "/offloaded", label: "Offloaded", Icon: IconArchive, className: "max-sm:hidden" },
];

export function BottomNav() {
  const { isNavActive, onNavigate } = useActiveNav();

  return (
    <nav
      className="fixed inset-x-0 bottom-0 z-30 flex h-[var(--tab-bar)] border-t border-line bg-card pb-[env(safe-area-inset-bottom)] lg:hidden"
      aria-label="Mobile navigation"
    >
      {NAV_ITEMS.map(({ href, label, Icon, className = "" }) => {
        const isActive = isNavActive(href);

        return (
          <Link
            key={href}
            href={href}
            onNavigate={() => onNavigate(href)}
            aria-current={isActive ? "page" : undefined}
            className={`relative flex flex-1 flex-col items-center justify-center gap-0.5 text-[11px] transition-colors ${
              isActive ? "font-semibold text-accent" : "font-medium text-muted hover:text-ink"
            } ${className}`}
          >
            {isActive && (
              <span
                aria-hidden="true"
                className="absolute top-1.5 h-0.5 w-7 rounded-full bg-accent animate-fade sm:top-0"
              />
            )}
            <Icon
              aria-hidden="true"
              className={`h-[30px] w-[30px] transition-transform max-sm:mt-1.5 sm:h-6 sm:w-6 ${isActive ? "scale-105" : ""}`}
            />
            <span className="max-sm:sr-only">{label}</span>
          </Link>
        );
      })}
    </nav>
  );
}
