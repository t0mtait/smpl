"use client";

import { createContext, useContext } from "react";

const TimezoneContext = createContext("UTC");

/**
 * The account's saved timezone. Server and browser both read it from here, so
 * they agree on what "today" is and hydration matches.
 */
export function TimezoneProvider({ timezone, children }: { timezone: string; children: React.ReactNode }) {
  return <TimezoneContext.Provider value={timezone || "UTC"}>{children}</TimezoneContext.Provider>;
}

export function useTimezone(): string {
  return useContext(TimezoneContext);
}
