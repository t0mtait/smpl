"use client";

import Link from "next/link";
import { useActiveNav } from "@/components/NavigationContext";
import {
  IconBox,
  IconFlame,
  IconHeart,
  IconHouse,
} from "@/components/icons";

/** The iPhone app's tabs and their colors, and the dashboard. Offloaded is reached from Profile, as in the app. */
const NAV_ITEMS = [
  { href: "/", label: "Dashboard", Icon: IconHouse, color: "text-info" },
  { href: "/wishlist", label: "Wishlist", Icon: IconHeart, color: "text-danger" },
  { href: "/items", label: "Inventory", Icon: IconBox, color: "text-accent" },
  { href: "/purgatory", label: "Purgatory", Icon: IconFlame, color: "text-clay-mark" },
];

export function BottomNav() {
  const { isNavActive, onNavigate } = useActiveNav();

  return (
    <nav
      className="fixed inset-x-0 bottom-0 z-30 flex h-[var(--tab-bar)] border-t border-line bg-card pb-[env(safe-area-inset-bottom)] lg:hidden"
      aria-label="Mobile navigation"
    >
      {NAV_ITEMS.map(({ href, label, Icon, color }) => {
        const isActive = isNavActive(href);

        return (
          <Link
            key={href}
            href={href}
            onNavigate={() => onNavigate(href)}
            aria-current={isActive ? "page" : undefined}
            className={`relative flex flex-1 flex-col items-center justify-center gap-0.5 text-[11px] transition-colors ${
              isActive ? "font-semibold text-ink" : "font-medium text-muted hover:text-ink"
            }`}
          >
            {isActive && (
              <span
                aria-hidden="true"
                className={`absolute top-1.5 h-0.5 w-7 rounded-full bg-current animate-fade sm:top-0 ${color}`}
              />
            )}
            <Icon
              aria-hidden="true"
              className={`h-[30px] w-[30px] transition-transform max-sm:mt-1.5 sm:h-6 sm:w-6 ${color} ${isActive ? "scale-105" : ""}`}
            />
            <span className="max-sm:sr-only">{label}</span>
          </Link>
        );
      })}
    </nav>
  );
}
