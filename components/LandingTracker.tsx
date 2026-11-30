"use client";

import { useEffect } from "react";

const SESSION_KEY = "smpl_landing_tracked";

export default function LandingTracker() {
  useEffect(() => {
    try {
      if (sessionStorage.getItem(SESSION_KEY)) return;
      sessionStorage.setItem(SESSION_KEY, "1");
    } catch {
      /* ignore */
    }
    fetch("/api/analytics", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ event: "landing_view" }),
      keepalive: true,
    }).catch(() => {});
  }, []);

  return null;
}
