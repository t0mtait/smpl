"use client";

import React, { createContext, useContext, useState, useEffect } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import { useWrites } from "@/components/WritesProvider";

export type NavSection = "dashboard" | "items" | "purgatory" | "offloaded" | "wishlist" | null;

interface NavigationContextType {
  activeSectionOverride: NavSection;
  setActiveSectionOverride: (section: NavSection) => void;
  /** The nav link just tapped, until its page shows. */
  pendingHref: string | null;
  setPendingHref: (href: string | null) => void;
}

const NavigationContext = createContext<NavigationContextType>({
  activeSectionOverride: null,
  setActiveSectionOverride: () => {},
  pendingHref: null,
  setPendingHref: () => {},
});

export function NavigationProvider({ children }: { children: React.ReactNode }) {
  const [activeSectionOverride, setActiveSectionOverride] = useState<NavSection>(null);
  const [pendingHref, setPendingHref] = useState<string | null>(null);
  const pathname = usePathname();

  useEffect(() => {
    setPendingHref(null);
    if (!pathname.startsWith("/items/")) {
      setActiveSectionOverride(null);
    }
  }, [pathname]);

  return (
    <NavigationContext.Provider value={{ activeSectionOverride, setActiveSectionOverride, pendingHref, setPendingHref }}>
      {children}
    </NavigationContext.Provider>
  );
}

export function useActiveNav() {
  const { activeSectionOverride, pendingHref, setPendingHref } = useContext(NavigationContext);
  const writes = useWrites();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  let returnTo: string | null = null;
  try {
    returnTo = searchParams?.get("returnTo") ?? null;
  } catch {}

  /** For a nav link's `onNavigate`. */
  const onNavigate = (href: string) => {
    writes.beforeNavigate();
    if (href !== pathname) setPendingHref(href);
  };

  const isNavActive = (href: string) => {
    if (pendingHref) return href === pendingHref;
    if (activeSectionOverride) {
      if (href === "/purgatory") return activeSectionOverride === "purgatory";
      if (href === "/offloaded") return activeSectionOverride === "offloaded";
      if (href === "/items") return activeSectionOverride === "items";
      if (href === "/wishlist") return activeSectionOverride === "wishlist";
      if (href === "/") return activeSectionOverride === "dashboard";
    }

    if (pathname.startsWith("/items/")) {
      if (returnTo?.startsWith("/purgatory")) return href === "/purgatory";
      if (returnTo?.startsWith("/offloaded")) return href === "/offloaded";
      if (returnTo?.startsWith("/wishlist")) return href === "/wishlist";
      return href === "/items";
    }

    if (href === "/") return pathname === "/";
    return pathname.startsWith(href);
  };

  return { isNavActive, onNavigate };
}

export function ActiveSectionSync({ section }: { section: NavSection }) {
  const { setActiveSectionOverride } = useContext(NavigationContext);
  useEffect(() => {
    setActiveSectionOverride(section);
    return () => setActiveSectionOverride(null);
  }, [section, setActiveSectionOverride]);

  return null;
}
