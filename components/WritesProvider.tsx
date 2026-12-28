"use client";

import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { WriteQueue } from "@/lib/optimistic";

const WritesContext = createContext<WriteQueue | null>(null);

/** Shared by every page, so a save carries on after the person moves to another one. */
export function WritesProvider({ children }: { children: ReactNode }) {
  const router = useRouter();
  const routerRef = useRef(router);
  useEffect(() => {
    routerRef.current = router;
  }, [router]);
  const [queue] = useState(() => new WriteQueue(() => routerRef.current.refresh()));
  return <WritesContext.Provider value={queue}>{children}</WritesContext.Provider>;
}

export function useWrites(): WriteQueue {
  const queue = useContext(WritesContext);
  if (!queue) throw new Error("useWrites needs WritesProvider");
  return queue;
}
