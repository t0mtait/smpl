import Link from "next/link";
import { redirect } from "next/navigation";
import type { Metadata } from "next";
import { currentUser } from "@/lib/auth";
import { ThemeToggle } from "@/components/ThemeToggle";
import {
  IconArchive,
  IconBox,
  IconCash,
  IconCheck,
  IconChart,
  IconFlame,
  IconHeart,
  IconRecycle,
  IconSearch,
} from "@/components/icons";
import GuestCooldown from "@/components/GuestCooldown";
import LandingTracker from "@/components/LandingTracker";
import { LegalLinks } from "@/components/LegalPage";
import {
  FaqAccordion,
  InteractivePreviewWidget,
  MobileAppShowcase,
  TestimonialsSection,
} from "@/components/LandingInteractive";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "smpl. — stop impulse buys. Wait 30 days.",
  description:
    "Stop impulse buying with a 30-day wishlist cooldown — and keep a calm, private home for everything you already own. Free, open-source and ad-free.",
  openGraph: {
    title: "smpl. — stop impulse buys. Wait 30 days.",
    description:
      "Stop impulse buying with a 30-day wishlist cooldown — and keep a calm, private home for everything you already own. Free, open-source and ad-free.",
    url: "https://gosmpl.app",
    siteName: "smpl.",
    images: [
      {
        url: "/og-image.png",
        width: 1200,
        height: 630,
        alt: "Stop impulse buying with a 30-day wishlist cooldown — and keep a calm, private home for everything you already own.",
      },
    ],
    locale: "en_US",
    type: "website",
  },
  twitter: {
    card: "summary_large_image",
    title: "smpl. — stop impulse buys. Wait 30 days.",
    description:
      "Stop impulse buying with a 30-day wishlist cooldown — and keep a calm, private home for everything you already own. Free, open-source and ad-free.",
    images: ["/og-image.png"],
  },
};

const FEATURES = [
  {
    icon: <IconHeart width={20} height={20} />,
    title: "Impulse cooldown (free)",
    body: "Add what you want to buy and let it wait. 30 days by default, or any duration per item. A percentage shows how far through the wait you are.",
  },
  {
    icon: <IconBox width={20} height={20} />,
    title: "One home for everything you own",
    body: "Log items with photos, brand, category, what you paid and what they're worth now. Search and filter in a click, edit any cell in place.",
  },
  {
    icon: <IconFlame width={20} height={20} />,
    title: "Purgatory, with a 30-day clock",
    body: "Not sure about something? Park it in purgatory. A progress ring fills over 30 days so \"maybe later\" turns into a real decision.",
  },
  {
    icon: <IconChart width={20} height={20} />,
    title: "See where the value sits",
    body: "A dashboard of what you own, quarter-by-quarter growth, value by category and a clear split of kept, parked and let-go items.",
  },
  {
    icon: <IconCash width={20} height={20} />,
    title: "Money not spent",
    body: "Every time you skip something you were tempted by, its price is added to a running total of what stayed in your pocket.",
  },
  {
    icon: <IconRecycle width={20} height={20} />,
    title: "Track what you let go of",
    body: "Record sales, donations and disposals. See lifetime proceeds and a running count of how much you've decluttered.",
  },
];

const STEPS = [
  { n: "1", title: "Add what you want", body: "See something you're tempted by? Add it with its price instead of checking out." },
  { n: "2", title: "Let it cool down", body: "A timer runs for 30 days, or whatever you set. Most cravings fade before it ends." },
  { n: "3", title: "Buy it or skip it", body: "Still want it? Buy it on purpose. Not anymore? Skip it and watch your money-not-spent total grow." },
];

function Check({ children }: { children: React.ReactNode }) {
  return (
    <li className="flex items-start gap-2 text-[14px] text-ink-soft">
      <IconCheck width={15} height={15} className="mt-0.5 shrink-0 text-accent" />
      <span>{children}</span>
    </li>
  );
}

export default async function WelcomePage() {
  // Signed-in visitors belong in the app.
  const user = await currentUser();
  if (user) redirect("/");

  return (
    <div className="min-h-screen bg-paper text-ink">
      <LandingTracker />
      {/* ---------- Nav ---------- */}
      <header className="sticky top-0 z-30 border-b border-line bg-shell/90 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-3 sm:px-6">
          <Link href="/welcome" className="flex items-center gap-2.5">
            <span className="display flex h-9 w-9 items-center justify-center rounded-xl bg-brand text-[19px] leading-none text-brand-fg">
              S
            </span>
            <span className="display text-[19px] leading-none tracking-[-0.01em]">smpl.</span>
          </Link>
          <nav className="flex items-center gap-3 sm:gap-6">
            <a href="#features" className="hidden text-sm text-ink-soft hover:text-ink sm:inline">
              Features
            </a>
            <a href="#compare" className="hidden text-sm text-ink-soft hover:text-ink lg:inline">
              Comparison
            </a>
            <a href="#mobile" className="hidden text-sm text-ink-soft hover:text-ink md:inline">
              Mobile
            </a>
            <a href="#stories" className="hidden text-sm text-ink-soft hover:text-ink md:inline">
              In practice
            </a>
            <a href="#pricing" className="hidden text-sm text-ink-soft hover:text-ink sm:inline">
              Pricing
            </a>
            <a href="#faq" className="hidden text-sm text-ink-soft hover:text-ink sm:inline">
              FAQ
            </a>
            <ThemeToggle variant="icon" />
            <Link href="/auth/login" className="btn-secondary px-3.5 py-1.5 text-[13px]">
              Sign in
            </Link>
            <Link href="/auth/register" className="btn-primary px-3.5 py-1.5 text-[13px]">
              Get started
            </Link>
          </nav>
        </div>
      </header>

      <main>
        {/* ---------- Hero with Interactive Preview Sandbox ---------- */}
        <section className="mx-auto grid max-w-6xl items-center gap-12 px-4 pb-12 pt-14 sm:px-6 lg:grid-cols-2 lg:pb-20 lg:pt-20">
          <div className="animate-rise">
            <p className="eyebrow">The impulse-buy cooldown</p>
            <h1 className="display mt-3 text-3xl sm:text-5xl lg:text-[52px] leading-[1.1] tracking-[-0.02em]">
              <span className="block">Stop impulse buying.</span>
              <span className="block text-accent">Wait 30 days.</span>
            </h1>
            <p className="mt-5 max-w-lg text-[16px] sm:text-[17px] leading-relaxed text-muted space-y-1">
              <span className="block">Put it on a 30-day wishlist and see the money you didn&apos;t spend.</span>
              <span className="block">Keep a calm, private home for everything you already own.</span>
              <span className="block">If you still want it when the timer ends, buy it on purpose. If not, keep the cash in your pocket.</span>
              <span className="block font-medium text-ink">Free. Private. No ads.</span>
            </p>
            <div className="mt-8 flex flex-wrap items-center gap-3">
              <Link href="/auth/register" className="btn-primary px-6 py-3 text-base">
                Start my cooldown list
              </Link>
              <Link href="/auth/login" className="btn-secondary px-6 py-3 text-base">
                Sign in
              </Link>
            </div>
            {/* Conversion trust badges */}
            <div className="mt-5 flex flex-wrap items-center gap-x-4 gap-y-2 text-[13px] text-muted">
              <span className="inline-flex items-center gap-1.5 font-medium text-ink-soft">
                <span className="font-bold text-accent">✓</span> Free wishlist &amp; cooldown
              </span>
              <span className="hidden text-line-strong sm:inline">•</span>
              <span className="inline-flex items-center gap-1.5 font-medium text-ink-soft">
                <span className="font-bold text-accent">✓</span> No credit card required for Free
              </span>
              <span className="hidden text-line-strong sm:inline">•</span>
              <span className="inline-flex items-center gap-1.5 font-medium text-ink-soft">
                <span className="font-bold text-accent">✓</span> 100% private &amp; ad-free
              </span>
              <span className="hidden text-line-strong sm:inline">•</span>
              <span className="inline-flex items-center gap-1.5 font-medium text-ink-soft">
                <span className="font-bold text-accent">✓</span> Self-hostable with Docker (MIT)
              </span>
            </div>
          </div>
          <GuestCooldown />
        </section>

        {/* ---------- Reality Check / Impact Metric Bar ---------- */}
        <section className="border-t border-line bg-wash/60">
          <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
            <div className="grid grid-cols-2 gap-6 md:grid-cols-4">
              <div className="text-center md:text-left">
                <div className="display text-2xl font-bold tracking-tight text-ink sm:text-3xl">30 days</div>
                <p className="mt-1 text-[13px] text-muted">Default cooling-off period, or set your own per item</p>
              </div>
              <div className="text-center md:text-left">
                <div className="display text-2xl font-bold tracking-tight text-accent sm:text-3xl">%</div>
                <p className="mt-1 text-[13px] text-muted">See exactly how far through the wait each item is</p>
              </div>
              <div className="text-center md:text-left">
                <div className="display text-2xl font-bold tracking-tight text-ink sm:text-3xl">$ saved</div>
                <p className="mt-1 text-[13px] text-muted">A running total of the money you didn&apos;t spend</p>
              </div>
              <div className="text-center md:text-left">
                <div className="display text-2xl font-bold tracking-tight text-ink sm:text-3xl">$0</div>
                <p className="mt-1 text-[13px] text-muted">To start. No card needed. Your data stays private and is never deleted if you downgrade.</p>
              </div>
            </div>
          </div>
        </section>

        {/* ---------- How it works ---------- */}
        <section className="border-y border-line bg-shell">
          <div className="mx-auto max-w-6xl px-4 py-16 sm:px-6">
            <h2 className="display text-center text-3xl sm:text-4xl">How it works</h2>
            <div className="mt-10 grid gap-5 md:grid-cols-3">
              {STEPS.map((s) => (
                <div key={s.n} className="card p-6">
                  <span className="display flex h-9 w-9 items-center justify-center rounded-full bg-brand text-brand-fg">
                    {s.n}
                  </span>
                  <h3 className="mt-4 text-lg font-semibold">{s.title}</h3>
                  <p className="mt-1.5 text-[14px] leading-relaxed text-muted">{s.body}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* ---------- Beyond the wishlist ---------- */}
        <section className="mx-auto max-w-6xl px-4 py-16 sm:px-6">
          <div className="mx-auto max-w-2xl text-center">
            <h2 className="display text-3xl sm:text-4xl">And a calm home for what you already own</h2>
            <p className="mt-3 text-[16px] text-muted">
              Keep track of your things, park the uncertain ones in purgatory, and record what you let go of.
            </p>
          </div>
          <div className="mx-auto mt-10 max-w-3xl">
            <InteractivePreviewWidget />
          </div>
        </section>

        {/* ---------- Features ---------- */}
        <section id="features" className="mx-auto max-w-6xl scroll-mt-16 px-4 py-16 sm:px-6 lg:py-24">
          <div className="mx-auto max-w-2xl text-center">
            <h2 className="display text-3xl sm:text-4xl">Everything you need, nothing you don&apos;t</h2>
            <p className="mt-3 text-[16px] text-muted">
              Built around one idea: buying less, on purpose.
            </p>
          </div>
          <div className="mt-12 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {FEATURES.map((f) => (
              <div key={f.title} className="card p-6">
                <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-accent-soft text-accent">
                  {f.icon}
                </span>
                <h3 className="mt-4 text-[17px] font-semibold">{f.title}</h3>
                <p className="mt-1.5 text-[14px] leading-relaxed text-muted">{f.body}</p>
              </div>
            ))}
          </div>
        </section>

        {/* ---------- Why smpl. vs Alternatives ---------- */}
        <section id="compare" className="scroll-mt-16 border-t border-line bg-shell py-16 sm:py-24">
          <div className="mx-auto max-w-6xl px-4 sm:px-6">
            <div className="mx-auto max-w-2xl text-center">
              <p className="eyebrow">Intentional by design</p>
              <h2 className="display mt-2 text-3xl sm:text-4xl">
                Why not just use a spreadsheet or notes app?
              </h2>
              <p className="mt-3 text-[16px] text-muted">
                Spreadsheets list things. smpl. transforms how you purchase, hold, and let go of possessions.
              </p>
            </div>

            <div className="mt-12 rounded-2xl border border-line bg-card p-1 shadow-sm">
              <table className="w-full table-fixed border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b border-line text-xs uppercase tracking-wider text-muted">
                    <th className="break-words px-2.5 py-3.5 sm:px-4 font-semibold">Capability</th>
                    <th className="rounded-t-lg bg-accent-soft/50 break-words px-2.5 py-3.5 sm:px-4 font-bold text-accent">smpl.</th>
                    <th className="break-words px-2.5 py-3.5 sm:px-4 font-medium">Spreadsheet (Excel / Sheets)</th>
                    <th className="hidden sm:table-cell break-words px-2.5 py-3.5 sm:px-4 font-medium">Notes App (Notion / Notes)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line/60 text-[13.5px] text-ink-soft">
                  <tr>
                    <td className="break-words px-2.5 py-3.5 sm:px-4 font-semibold text-ink">Setup &amp; Logging</td>
                    <td className="bg-accent-soft/30 break-words px-2.5 py-3.5 sm:px-4 font-medium text-accent">Zero setup — camera photos, values &amp; categories ready in seconds</td>
                    <td className="break-words px-2.5 py-3.5 sm:px-4 text-muted">Hours formatting tables, formulas &amp; manual fields</td>
                    <td className="hidden sm:table-cell break-words px-2.5 py-3.5 sm:px-4 text-muted">Blank page, unstructured photos &amp; inconsistent bullet points</td>
                  </tr>
                  <tr>
                    <td className="break-words px-2.5 py-3.5 sm:px-4 font-semibold text-ink">Impulse Buy Blocker</td>
                    <td className="bg-accent-soft/30 break-words px-2.5 py-3.5 sm:px-4 font-medium text-accent">Built-in cooldown timer (30 days by default) with percentage progress</td>
                    <td className="break-words px-2.5 py-3.5 sm:px-4 text-muted">None — static row in a workbook</td>
                    <td className="hidden sm:table-cell break-words px-2.5 py-3.5 sm:px-4 text-muted">None — bookmarks bought on whim</td>
                  </tr>
                  <tr>
                    <td className="break-words px-2.5 py-3.5 sm:px-4 font-semibold text-ink">Letting Go Pipeline</td>
                    <td className="bg-accent-soft/30 break-words px-2.5 py-3.5 sm:px-4 font-medium text-accent">30-day Purgatory removes emotional friction before deciding</td>
                    <td className="break-words px-2.5 py-3.5 sm:px-4 text-muted">Passive row edits with zero momentum</td>
                    <td className="hidden sm:table-cell break-words px-2.5 py-3.5 sm:px-4 text-muted">No decluttering or decision pipeline</td>
                  </tr>
                  <tr>
                    <td className="break-words px-2.5 py-3.5 sm:px-4 font-semibold text-ink">Money Not Spent</td>
                    <td className="bg-accent-soft/30 break-words px-2.5 py-3.5 sm:px-4 font-medium text-accent">Running total of purchases you skipped, with the price of each</td>
                    <td className="break-words px-2.5 py-3.5 sm:px-4 text-muted">Manual formulas you have to remember to update</td>
                    <td className="hidden sm:table-cell break-words px-2.5 py-3.5 sm:px-4 text-muted">No running totals or progress</td>
                  </tr>
                  <tr>
                    <td className="break-words px-2.5 py-3.5 sm:px-4 font-semibold text-ink">Data Ownership</td>
                    <td className="bg-accent-soft/30 break-words px-2.5 py-3.5 sm:px-4 font-medium text-accent">1-click JSON export on every plan, CSV on Pro. Downgrades never delete your data</td>
                    <td className="break-words px-2.5 py-3.5 sm:px-4 text-muted">Manual local files</td>
                    <td className="hidden sm:table-cell break-words px-2.5 py-3.5 sm:px-4 text-muted">Proprietary exports with broken images</td>
                  </tr>
                  <tr>
                    <td className="break-words px-2.5 py-3.5 sm:px-4 font-semibold text-ink">Self-Hosting</td>
                    <td className="rounded-b-lg bg-accent-soft/30 break-words px-2.5 py-3.5 sm:px-4 font-medium text-accent">Self-hostable with Docker (MIT), your data stays on your machine</td>
                    <td className="break-words px-2.5 py-3.5 sm:px-4 text-muted">Local files only, no sync or web UI</td>
                    <td className="hidden sm:table-cell break-words px-2.5 py-3.5 sm:px-4 text-muted">Proprietary cloud only, no self-hosting</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
        </section>

        {/* ---------- Mobile App Showcase Illustration ---------- */}
        <div id="mobile" className="scroll-mt-16">
          <MobileAppShowcase />
        </div>

        {/* ---------- Customer Stories & Testimonials ---------- */}
        <div id="stories" className="scroll-mt-16">
          <TestimonialsSection />
        </div>

        {/* ---------- Pricing ---------- */}
        <section id="pricing" className="scroll-mt-16 border-y border-line bg-shell">
          <div className="mx-auto max-w-5xl px-4 py-16 sm:px-6 lg:py-24">
            <h2 className="display text-center text-3xl sm:text-4xl">Simple pricing</h2>
            <p className="mt-3 text-center text-[16px] text-muted">Start free. Upgrade only if you want more.</p>
            <div className="mt-10 grid gap-5 md:grid-cols-2 items-stretch">
              <div className="card flex flex-col justify-between p-7">
                <div>
                  <h3 className="text-lg font-semibold">Free</h3>
                  <div className="mt-2 display text-4xl">$0</div>
                  <p className="text-[13px] text-muted">&nbsp;</p>
                  <ul className="mt-5 space-y-2.5">
                    <Check>Unlimited tracked items</Check>
                    <Check>Dashboard &amp; analytics</Check>
                    <Check>Purgatory &amp; offload tracking</Check>
                    <Check>Wishlist with impulse cooldown &amp; custom durations</Check>
                    <Check>Money-not-spent counter</Check>
                    <Check>Limited custom categories</Check>
                    <Check>Download your data as JSON</Check>
                    <Check>Self-hostable with Docker (MIT)</Check>
                  </ul>
                </div>
                <div className="mt-7">
                  <Link href="/auth/register" className="btn-secondary w-full">
                    Get started
                  </Link>
                </div>
              </div>
              <div className="card relative border-accent/40 p-7 ring-1 ring-accent/20 flex flex-col justify-between">
                <span className="absolute right-5 top-5 rounded-full bg-accent-soft px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-accent">
                  Pro
                </span>
                <div>
                  <h3 className="text-lg font-semibold">Pro</h3>
                  <div className="mt-2 flex items-baseline gap-2">
                    <span className="display text-4xl">$4.29</span>
                    <span className="text-sm text-muted">/ month</span>
                  </div>
                  <p className="text-[13px] text-muted">or $34.99 / year • 14-day free trial, card required</p>
                  <ul className="mt-5 space-y-2.5">
                    <Check>Everything in Free</Check>
                    <Check>Unlimited custom categories &amp; subcategories</Check>
                    <Check>Spreadsheet and zip export</Check>
                    <Check>Priority support for calm indie software</Check>
                  </ul>
                </div>
                <div className="mt-7">
                  <Link href="/auth/register" className="btn-primary w-full">
                    Free Trial
                  </Link>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* ---------- FAQ Accordion ---------- */}
        <div id="faq" className="scroll-mt-16">
          <FaqAccordion />
        </div>

        {/* ---------- Final CTA ---------- */}
        <section className="mx-auto max-w-3xl px-4 py-16 text-center sm:px-6 lg:py-24">
          <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-brand text-brand-fg">
            <IconArchive width={22} height={22} />
          </span>
          <h2 className="display mt-5 text-3xl sm:text-4xl">Ready to stop buying things you don&apos;t want?</h2>
          <p className="mt-3 text-[16px] text-muted">
            It takes a minute to start. Your list stays yours alone.
          </p>
          <div className="mt-8 flex flex-col items-center gap-6">
            <Link href="/auth/register" className="btn-primary px-7 py-3 text-base">
              Create your free account
            </Link>
            <p className="inline-flex items-center gap-2 text-[13px] text-muted">
              <IconSearch width={14} height={14} />
              Add it to your home screen from the phone browser
            </p>
          </div>
        </section>
      </main>

      <footer className="border-t border-line">
        <div className="mx-auto flex max-w-6xl items-center justify-center gap-4 px-4 py-6 text-[13px] text-muted sm:px-6">
          <span>© {new Date().getFullYear()} smpl.</span>
          <LegalLinks />
        </div>
      </footer>
    </div>
  );
}
