"use client";

import { useEffect, useRef } from "react";
import { useRouter } from "next/navigation";

/** Saves the browser's timezone when it differs from the account's. */
export function TimezoneSync({ saved }: { saved: string }) {
  const router = useRouter();
  const sent = useRef("");
  useEffect(() => {
    const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone;
    if (!timezone || timezone === saved || sent.current === timezone) return;
    sent.current = timezone;
    fetch("/api/user/profile", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ timezone }),
    })
      .then((res) => {
        if (res.ok) router.refresh();
      })
      .catch(() => {});
  }, [saved, router]);
  return null;
}
