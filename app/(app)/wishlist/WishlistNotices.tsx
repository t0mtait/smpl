"use client";

import Link from "next/link";
import { IconArrowRight, IconCheck } from "@/components/icons";

export function ConvertedNotice({ notice }: { notice: { name: string; id: number } }) {
  return (
    <div className="flex items-center justify-between rounded-xl border border-accent bg-accent-soft px-4 py-3 text-sm text-accent">
      <div className="flex items-center gap-2">
        <IconCheck width={18} height={18} />
        <span><strong>{notice.name}</strong> was moved to your inventory!</span>
      </div>
      <Link href={`/items/${notice.id}`} className="inline-flex items-center gap-1 font-semibold underline hover:text-accent-solid">View item <IconArrowRight aria-hidden="true" /></Link>
    </div>
  );
}
