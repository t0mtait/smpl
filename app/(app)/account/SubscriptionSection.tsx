"use client";

import type { User } from "@/lib/db";
import { IconCloud, IconExport, IconHierarchy, IconSparkles } from "@/components/icons";

type Interval = "trial" | "monthly" | "yearly";

export default function SubscriptionSection({
  user,
  isPro,
  stripeEnabled,
  offerTrial,
  subInterval,
  setSubInterval,
  subBusy,
  subMsg,
  handleSubscribe,
  setConfirmCancelSub,
}: {
  user: User;
  isPro: boolean;
  stripeEnabled: boolean;
  offerTrial: boolean;
  subInterval: Interval;
  setSubInterval: (v: Interval) => void;
  subBusy: boolean;
  subMsg: { type: "success" | "error"; text: string } | null;
  handleSubscribe: (plan: "free" | "premium", interval?: Interval) => void | Promise<void>;
  setConfirmCancelSub: (v: boolean) => void;
}) {
  return (
        <section id="subscription" className="card p-4 sm:p-5 scroll-mt-6 flex flex-col h-full justify-between">
          <div>
            <div className="flex flex-wrap items-baseline justify-between gap-2">
            <div className="flex items-center gap-2">
              <h2 className="display text-lg">Membership & plan</h2>
              {isPro ? (
                <span className="inline-flex items-center gap-1 rounded-full bg-accent-soft px-2 py-0.5 text-[11px] font-bold uppercase tracking-wider text-accent">
                  <IconSparkles width={10} height={10} />
                  Pro Active
                </span>
              ) : (
                <span className="inline-flex items-center rounded-full bg-wash px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wider text-muted">
                  Free Tier
                </span>
              )}
            </div>

            {isPro && (
              <button
                type="button"
                onClick={() => setConfirmCancelSub(true)}
                disabled={subBusy}
                className="text-[11px] text-muted underline hover:text-danger transition-colors"
              >
                Cancel subscription
              </button>
            )}
          </div>

          <p className="mt-1 text-xs text-muted">
            {isPro
              ? user.subscriptionInterval === "trial"
                ? user.subscriptionRenewsAt
                  ? `Free trial until ${user.subscriptionRenewsAt}, then $4.29/mo.`
                  : "Free trial, then $4.29/mo."
                : `Unlocked on a ${user.subscriptionInterval || "monthly"} plan${
                    user.subscriptionRenewsAt ? ` (renews on ${user.subscriptionRenewsAt})` : ""
                  }.`
              : "Upgrade to unlock unlimited categories and full data export."}
          </p>

          {subMsg && (
            <div
              className={`mt-3 rounded-lg p-2.5 text-xs ${
                subMsg.type === "success"
                  ? "border border-accent/30 bg-accent-soft text-accent"
                  : "border border-danger-line bg-danger-soft text-danger"
              }`}
            >
              {subMsg.text}
            </div>
          )}

          {!stripeEnabled && (
            <p className="mt-3 rounded-lg border border-line bg-wash px-3 py-2 text-xs text-muted">
              Billing is not configured on this server, so plans can&apos;t be changed here.
              Self-hosting smpl? Everything you own stays free on your own install.
            </p>
          )}

          {/* Pricing selector */}
          <div className="mt-3.5 flex items-center justify-center">
            <div className="inline-flex flex-wrap justify-center rounded-xl border border-line bg-paper p-0.5 shadow-sm gap-0.5">
              {offerTrial && (
                <button
                  type="button"
                  onClick={() => setSubInterval("trial")}
                  className={`flex items-center gap-1 rounded-lg px-3 py-1 text-xs font-medium transition-all ${
                    subInterval === "trial"
                      ? "bg-brand text-brand-fg shadow-sm"
                      : "text-muted hover:text-ink"
                  }`}
                >
                  <span>Free Trial (14 days)</span>
                  <span className="rounded-full bg-accent-soft px-1.5 py-0.5 text-[9px] font-bold text-accent">
                    $0
                  </span>
                </button>
              )}
              <button
                type="button"
                onClick={() => setSubInterval("monthly")}
                className={`rounded-lg px-3 py-1 text-xs font-medium transition-all ${
                  subInterval === "monthly"
                    ? "bg-brand text-brand-fg shadow-sm"
                    : "text-muted hover:text-ink"
                }`}
              >
                Monthly ($4.29/mo)
              </button>
              <button
                type="button"
                onClick={() => setSubInterval("yearly")}
                className={`flex items-center gap-1 rounded-lg px-3 py-1 text-xs font-medium transition-all ${
                  subInterval === "yearly"
                    ? "bg-brand text-brand-fg shadow-sm"
                    : "text-muted hover:text-ink"
                }`}
              >
                <span>Yearly ($34.99/yr)</span>
                <span className="rounded-full bg-accent-soft px-1.5 py-0.5 text-[9px] font-bold text-accent">
                  -32%
                </span>
              </button>
            </div>
          </div>

          {/* Pro Tier Card */}
          <div className="mt-3.5">
            <div
              className={`flex flex-col justify-between rounded-xl border p-4 transition-all ${
                isPro
                  ? "border-accent bg-accent-soft/20 ring-1 ring-accent"
                  : "border-accent/40 bg-paper shadow-sm"
              }`}
            >
              <div>
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-1.5">
                    <h3 className="text-xs font-semibold text-ink">Pro Plan</h3>
                    <IconSparkles width={13} height={13} className="text-accent" />
                  </div>
                  {isPro ? (
                    <span className="rounded bg-accent-soft px-1.5 py-0.5 text-[10px] font-bold text-accent">
                      Active
                    </span>
                  ) : (
                    <span className="rounded-full bg-accent-soft px-2 py-0.5 text-[9px] font-bold uppercase tracking-wider text-accent">
                      Upgrade
                    </span>
                  )}
                </div>
                <div className="mt-1 flex items-baseline gap-1.5">
                  <span className="display text-2xl font-semibold text-ink">
                    {subInterval === "trial" ? "$0" : subInterval === "yearly" ? "$34.99" : "$4.29"}
                  </span>
                  <span className="text-[11px] text-muted">
                    {subInterval === "trial"
                      ? "for 14 days, then $4.29/mo. Card required. Cancel anytime."
                      : subInterval === "yearly"
                      ? "USD / yr ($2.92/mo)"
                      : "USD / month"}
                  </span>
                </div>

                <ul className="mt-2.5 space-y-1.5 text-xs text-ink-soft">
                  <li className="flex items-center gap-1.5">
                    <IconHierarchy width={14} height={14} className="text-accent shrink-0" />
                    <span>Unlimited custom categories & subcategories</span>
                  </li>
                  <li className="flex items-center gap-1.5">
                    <IconExport width={14} height={14} className="text-accent shrink-0" />
                    <span>Spreadsheet and zip export</span>
                  </li>
                  <li className="flex items-center gap-1.5">
                    <IconSparkles width={14} height={14} className="text-accent shrink-0" />
                    <span>Priority support for calm, indie software</span>
                  </li>
                </ul>
              </div>

              <div className="mt-3.5">
                {isPro ? (
                  user.subscriptionInterval !== subInterval ? (
                    <button
                      type="button"
                      onClick={() => handleSubscribe("premium", subInterval)}
                      disabled={subBusy}
                      className="btn-primary w-full text-xs py-1.5"
                    >
                      {subBusy
                        ? "Updating…"
                        : user.subscriptionInterval === "trial" && subInterval === "monthly"
                        ? "Manage billing"
                        : `Switch to ${subInterval === "yearly" ? "Yearly ($34.99/yr)" : "Monthly ($4.29/mo)"}`}
                    </button>
                  ) : (
                    <div className="rounded-lg bg-accent-soft py-1.5 text-center text-xs font-semibold text-accent">
                      Active Subscription
                    </div>
                  )
                ) : (
                  <button
                    type="button"
                    onClick={() => handleSubscribe("premium", subInterval)}
                    disabled={subBusy}
                    className="btn-primary w-full text-xs py-1.5 shadow-sm"
                  >
                    <IconSparkles width={13} height={13} />
                    {subBusy
                      ? "Upgrading…"
                      : subInterval === "trial"
                      ? "Start 14-Day Free Trial — $0"
                      : `Upgrade to Pro — ${subInterval === "yearly" ? "$34.99/yr" : "$4.29/mo"}`}
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>

        {/* Free Trial & Cancellation */}
        {offerTrial && (
          <div className="mt-3.5 border-t border-line-soft pt-3 shrink-0">
            <div className="flex items-start gap-2 text-[11px] text-muted leading-relaxed">
              <span className="font-semibold text-ink shrink-0">14-Day Free Trial:</span>
              <span>Try every Pro feature for 14 days. A card is required. Cancel anytime.</span>
            </div>
          </div>
        )}

        {/* Self-Hosting note */}
        <div className="mt-2.5 border-t border-line-soft pt-2.5 shrink-0">
          <div className="flex items-start gap-2 text-[11px] text-muted leading-relaxed">
            <span className="font-semibold text-accent shrink-0 flex items-center gap-1">
              <IconCloud width={12} height={12} />
              Self-Hosting:
            </span>
            <span>
              Self-hostable with Docker (MIT) — see the README for the one-command setup.
            </span>
          </div>
        </div>
      </section>
  );
}
