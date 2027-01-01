import type { ReactNode } from "react";
import { TILE_BODY } from "@/components/DashboardTiles";
import { PAGE_SIZE } from "@/components/ui";

/**
 * What a page shows while its data loads. Each skeleton repeats the size and
 * place of the real page's parts, so nothing moves when the page arrives.
 * If a page's layout changes, change its skeleton too.
 */
function Skeleton({ className, children }: { className?: string; children: ReactNode }) {
  return (
    <div role="status">
      <span className="sr-only">Loading</span>
      <div aria-hidden="true" className={className}>
        {children}
      </div>
    </div>
  );
}

function Bone({ className, round = "rounded-lg" }: { className: string; round?: string }) {
  return <div className={`${round} bg-line-soft motion-safe:animate-pulse ${className}`} />;
}

const times = (count: number, render: (index: number) => ReactNode) =>
  Array.from({ length: count }, (_, index) => render(index));

function SearchBone() {
  return (
    <div className="w-full shrink-0 sm:w-72">
      <span className="label max-sm:hidden">Search</span>
      <div className="flex gap-2">
        <Bone className="h-[42px] flex-1 sm:h-10" />
        <Bone className="h-[42px] w-[42px] sm:hidden" />
      </div>
    </div>
  );
}

/** Phones: stacked cards. From sm: a table. The same switch as the real lists. */
function RowsBone() {
  return (
    <div className="card overflow-hidden">
      <div className="divide-y divide-line-soft sm:hidden">
        {times(PAGE_SIZE, (i) => (
          <div key={i} className="flex items-start gap-3 p-3">
            <Bone className="h-11 w-11 shrink-0" />
            <div className="h-[75px] min-w-0 flex-1 space-y-2">
              <Bone className="h-4 w-3/5" />
              <Bone className="h-3 w-2/5" />
            </div>
          </div>
        ))}
      </div>
      <div className="hidden sm:block">
        <div className="h-11 border-b border-line" />
        {times(PAGE_SIZE, (i) => (
          <div key={i} className="flex h-12 items-center gap-6 border-b border-line-soft px-3 xl:h-[72px]">
            <Bone className="h-4 w-4 shrink-0" round="rounded" />
            <Bone className={`h-4 ${i % 3 === 0 ? "w-1/4" : "w-1/3"}`} />
            <Bone className="ml-auto h-4 w-1/6" />
            <Bone className="h-4 w-1/6" />
          </div>
        ))}
      </div>
      <div className="h-14" />
    </div>
  );
}

const CONTROLS = "flex w-full flex-col gap-2.5 sm:flex-row sm:flex-wrap sm:items-end";

export function InventorySkeleton() {
  return (
    <Skeleton className="space-y-3 sm:space-y-5">
      <div className={CONTROLS}>
        <SearchBone />
        <div className="hidden sm:flex sm:items-end sm:gap-2.5">
          <Bone className="h-10 sm:w-32" />
          <Bone className="h-10 sm:w-36" />
          <Bone className="h-10 sm:w-36" />
        </div>
        <Bone className="ml-auto h-9 w-20 max-sm:hidden" />
      </div>
      <Bone className="h-4 w-20 sm:hidden" />
      <RowsBone />
    </Skeleton>
  );
}

export function PurgatorySkeleton() {
  return (
    <Skeleton className="space-y-4 sm:space-y-5">
      <div className={CONTROLS}>
        <SearchBone />
        <Bone className="h-10 w-40 shrink-0 max-sm:hidden" />
      </div>
      <RowsBone />
    </Skeleton>
  );
}

export function OffloadedSkeleton() {
  return (
    <Skeleton className="space-y-4 sm:space-y-5">
      <div className={CONTROLS}>
        <SearchBone />
        <div className="hidden sm:flex sm:items-end sm:gap-3">
          <Bone className="h-10 sm:w-36" />
          <Bone className="h-10 sm:w-40" />
          <Bone className="col-span-2 h-10 sm:w-40" />
        </div>
      </div>
      <RowsBone />
    </Skeleton>
  );
}

export function WishlistSkeleton() {
  return (
    <Skeleton className="space-y-3">
      <div className={CONTROLS}>
        <SearchBone />
        <div className="hidden sm:flex sm:gap-2.5">
          <Bone className="h-10 sm:w-32" />
          <Bone className="h-10 sm:w-36" />
        </div>
        <Bone className="h-4 w-24 sm:ml-auto sm:h-9 sm:w-60" />
      </div>
      <RowsBone />
    </Skeleton>
  );
}

function ChartBone({ title }: { title: string }) {
  return (
    <div className="card flex min-h-0 flex-col p-4 sm:p-5">
      <h2 className="display mb-3 text-lg">{title}</h2>
      <Bone className="min-h-[200px] flex-1 lg:min-h-0" />
    </div>
  );
}

function TileBone({ title }: { title: string }) {
  return (
    <div className="card p-4">
      <div className="mb-2 flex items-baseline justify-between gap-3">
        <h2 className="display truncate text-[15px] leading-6">{title}</h2>
      </div>
      <Bone className={`max-md:h-[144px] ${TILE_BODY}`} />
    </div>
  );
}

export function DashboardSkeleton() {
  return (
    <Skeleton className="grid gap-4 lg:h-[calc(100dvh-6rem)] lg:min-h-[440px] lg:grid-rows-[auto_minmax(0,560px)] lg:content-center">
      <div className="grid gap-4 md:grid-cols-2">
        <TileBone title="EOL Summary" />
        <TileBone title="Purgatory Summary" />
      </div>
      <div className="grid min-h-0 items-stretch gap-4 lg:grid-cols-2 lg:grid-rows-[minmax(0,1fr)]">
        <ChartBone title="Possessions by quarter" />
        <ChartBone title="Items by category" />
      </div>
    </Skeleton>
  );
}

export function ItemSkeleton() {
  return (
    <Skeleton className="space-y-7">
      <Bone className="h-5 w-24" />
      <div className="space-y-6">
        <div className="pt-5 sm:pl-5 sm:pt-0">
          <Bone className="h-11 w-72 max-w-full" />
          <div className="mt-4 flex gap-2">
            <Bone className="h-[38px] w-32" />
            <Bone className="h-[38px] w-28" />
          </div>
        </div>
        <div className="card grid grid-cols-2 gap-x-4 gap-y-5 p-6 sm:grid-cols-4">
          {times(10, (i) => (
            <div key={i}>
              <Bone className="mb-1.5 h-4 w-16" />
              <Bone className="h-5 w-24" />
            </div>
          ))}
        </div>
        <div className="card h-[150px]" />
      </div>
    </Skeleton>
  );
}

export function AccountSkeleton() {
  return (
    <Skeleton className="space-y-4">
      <div className="card">
        <h2 className="display flex min-h-[56px] items-center px-4 text-lg sm:px-5">Profile Options</h2>
        <div className="space-y-3.5 px-4 pb-4 pt-1 sm:px-5 sm:pb-5">
          <div className="flex flex-col items-center gap-4 sm:flex-row">
            <Bone className="h-[62px] w-[62px] shrink-0" round="rounded-full" />
            <Bone className="h-[218px] w-full sm:h-[61px] sm:flex-1" />
          </div>
          <Bone className="h-12 sm:h-9" />
        </div>
      </div>
      {["Data and Security", "Membership", "Preference Options"].map((title) => (
        <div key={title} className="card">
          <h2 className="display flex min-h-[56px] items-center px-4 text-lg sm:px-5">{title}</h2>
        </div>
      ))}
    </Skeleton>
  );
}
