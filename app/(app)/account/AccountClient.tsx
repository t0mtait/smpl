"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { User } from "@/lib/db";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { IconChevronRight } from "@/components/icons";
import { ThemeChoice } from "@/components/ThemeToggle";
import { LegalLinks } from "@/components/LegalPage";
import { setClientCurrency } from "@/lib/format";
import { compressImage } from "@/lib/image-compression";
import ProfileSection, { type ProfilePayload, type ProfileResult } from "./ProfileSection";
import CategoriesSection, { type UserCategoryData } from "./CategoriesSection";
import SubscriptionSection, { PlanBadge } from "./SubscriptionSection";
import AccountSection from "./AccountSection";
import AutoPhotosToggle from "./AutoPhotosToggle";
import DataSection from "./DataSection";
import DeleteAccount from "./DeleteAccount";
import PasswordForm from "./PasswordForm";
import type { DeletedEntry } from "./RecentlyDeleted";
import type { ShareWinStats } from "@/components/ShareWinModal";

export type { UserCategoryData } from "./CategoriesSection";

type Interval = "trial" | "monthly" | "yearly";

interface AccountStats {
  totalItems?: number;
  ownedCount?: number;
  purgatoryCount?: number;
  offloadedCount?: number;
  wishlistCount?: number;
}

interface AccountClientProps {
  deletedItems?: DeletedEntry[];
  stripeEnabled?: boolean;
  /** True while the account has never had a free trial or a subscription. */
  trialAvailable?: boolean;
  initialUser: User;
  /** Set after Google sign-in removed an unproven password. */
  googleLinkedNotice?: boolean;
  /** Back from checkout: show the plan. */
  showMembership?: boolean;
  initialCategories?: UserCategoryData[];
  stats?: AccountStats;
  initialBackup?: unknown;
  /** True when the server has photo-search credentials. */
  autoPhotosAvailable?: boolean;
  shareStats: ShareWinStats;
}

/**
 * The interval the plan card starts on. "trial" is only offered to a Free
 * account that has not had one, so nobody is offered "Switch to Free Trial".
 */
function initialIntervalFor(user: User, trialAvailable: boolean): Interval {
  if (user.plan !== "premium" && trialAvailable) return "trial";
  return user.subscriptionInterval === "yearly" ? "yearly" : "monthly";
}

export default function AccountClient({ initialUser, initialCategories = [], stripeEnabled = true, trialAvailable = false, autoPhotosAvailable = false, googleLinkedNotice = false, showMembership = false, shareStats, deletedItems = [] }: AccountClientProps) {
  const router = useRouter();

  const [user, setUser] = useState<User>(initialUser);
  const [categories, setCategories] = useState<UserCategoryData[]>(initialCategories);
  const [catBusy, setCatBusy] = useState(false);
  const [catError, setCatError] = useState<string | null>(null);

  const [profileBusy, setProfileBusy] = useState(false);
  const [avatarBusy, setAvatarBusy] = useState(false);

  const [subInterval, setSubInterval] = useState<Interval>(() =>
    initialIntervalFor(initialUser, trialAvailable)
  );
  const [subBusy, setSubBusy] = useState(false);
  const [subMsg, setSubMsg] = useState<{ type: "success" | "error"; text: string } | null>(null);
  const [confirmCancelSub, setConfirmCancelSub] = useState(false);

  // Keep categories in sync with server revalidations
  useEffect(() => {
    setCategories(initialCategories);
  }, [initialCategories]);

  const isPro = user.plan === "premium";
  /** False only for accounts that have never set a password. */
  const hasPassword = user.hasPassword !== false;

  const offerTrial = trialAvailable && !isPro;
  const uiSubInterval: Interval = subInterval === "trial" && !offerTrial ? "monthly" : subInterval;

  const mutateCategories = async (body: Record<string, unknown>) => {
    setCatBusy(true);
    setCatError(null);
    try {
      const res = await fetch("/api/user/categories", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = (await res.json()) as { categories?: UserCategoryData[]; error?: string };
      if (!res.ok) throw new Error(data.error || "Failed to update category");
      if (data.categories) setCategories(data.categories);
      router.refresh();
      return true;
    } catch (err: unknown) {
      setCatError(err instanceof Error ? err.message : "Failed to update category");
      return false;
    } finally {
      setCatBusy(false);
    }
  };

  const handleSaveProfile = async (payload: ProfilePayload): Promise<ProfileResult> => {
    setProfileBusy(true);
    try {
      const res = await fetch("/api/user/profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      if (!res.ok) {
        const data = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(data.error || "Failed to update account");
      }

      const data = (await res.json()) as { user?: User };
      if (data.user) {
        setUser(data.user);
        if (data.user.currency) {
          setClientCurrency(data.user.currency);
        }
      }
      router.refresh();
      return { ok: true };
    } catch (err: unknown) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : "Failed to update account",
      };
    } finally {
      setProfileBusy(false);
    }
  };

  const handleToggleAutoPhotos = async (autoPhotos: boolean): Promise<ProfileResult> => {
    try {
      const res = await fetch("/api/user/profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ autoPhotos }),
      });
      if (!res.ok) {
        const data = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(data.error || "Failed to update photo setting");
      }
      const data = (await res.json()) as { user?: User };
      if (data.user) setUser(data.user);
      router.refresh();
      return { ok: true };
    } catch (err: unknown) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : "Failed to update photo setting",
      };
    }
  };

  const handleUploadAvatar = async (file: File): Promise<ProfileResult> => {
    setAvatarBusy(true);
    try {
      const compressed = await compressImage(file, { maxWidth: 800, maxHeight: 800, quality: 0.85 });
      const formData = new FormData();
      formData.append("photo", compressed);

      const res = await fetch("/api/user/avatar", {
        method: "POST",
        body: formData,
      });

      if (!res.ok) {
        const data = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(data.error || "Failed to upload photo");
      }

      const data = (await res.json()) as { user?: User };
      if (data.user) setUser(data.user);
      router.refresh();
      return { ok: true };
    } catch (err: unknown) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : "Failed to upload photo",
      };
    } finally {
      setAvatarBusy(false);
    }
  };

  const handleRemoveAvatar = async (): Promise<ProfileResult> => {
    setAvatarBusy(true);
    try {
      const res = await fetch("/api/user/avatar", { method: "DELETE" });
      if (!res.ok) {
        const data = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(data.error || "Failed to remove photo");
      }

      const data = (await res.json()) as { user?: User };
      if (data.user) setUser(data.user);
      router.refresh();
      return { ok: true };
    } catch (err: unknown) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : "Failed to remove photo",
      };
    } finally {
      setAvatarBusy(false);
    }
  };

  const handleSubscribe = async (
    targetPlan: "free" | "premium",
    targetInterval: Interval = uiSubInterval
  ) => {
    setSubBusy(true);
    setSubMsg(null);
    try {
      if (targetPlan === "premium") {
        // Redirect to Stripe Hosted Checkout
        const res = await fetch("/api/stripe/checkout", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ interval: targetInterval }),
        });
        const data = (await res.json()) as { url?: string; error?: string };
        if (!res.ok) throw new Error(data.error || "Failed to start checkout");
        if (data.url) {
          window.location.href = data.url;
          return;
        }
      }

      // Managing or cancelling an existing subscription goes through Stripe's portal.
      const res = await fetch("/api/stripe/portal", {
        method: "POST",
      });
      const data = (await res.json()) as { url?: string; error?: string };
      if (res.ok && data.url) {
        window.location.href = data.url;
        return;
      }
      throw new Error(data.error || "Billing is not available right now.");
    } catch (err: unknown) {
      setSubMsg({
        type: "error",
        text: err instanceof Error ? err.message : "Failed to update subscription",
      });
    } finally {
      setSubBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      {googleLinkedNotice && (
        <p role="status" className="rounded-lg border border-line bg-wash px-3 py-2 text-sm text-ink">
          Google sign-in is now linked. We removed the old password because this email had never been
          verified. You can set a new one below.
        </p>
      )}
      <AccountSection id="profile" title="Profile Options" defaultOpen>
        <ProfileSection
          user={user}
          hasPassword={hasPassword}
          profileBusy={profileBusy}
          avatarBusy={avatarBusy}
          onSave={handleSaveProfile}
          onUploadAvatar={handleUploadAvatar}
          onRemoveAvatar={handleRemoveAvatar}
        />
      </AccountSection>

      <AccountSection id="data" title="Data and Security" defaultOpen={googleLinkedNotice}>
        <PasswordForm hasPassword={hasPassword} busy={profileBusy} onSave={handleSaveProfile} />
        <DataSection isPro={isPro} deletedItems={deletedItems} shareStats={shareStats} />
      </AccountSection>

      <AccountSection
        id="subscription"
        title="Membership"
        badge={stripeEnabled ? <PlanBadge isPro={isPro} /> : null}
        defaultOpen={showMembership}
      >
        <SubscriptionSection
          user={user}
          isPro={isPro}
          stripeEnabled={stripeEnabled}
          offerTrial={offerTrial}
          subInterval={uiSubInterval}
          setSubInterval={setSubInterval}
          subBusy={subBusy}
          subMsg={subMsg}
          handleSubscribe={handleSubscribe}
          setConfirmCancelSub={setConfirmCancelSub}
        />
      </AccountSection>

      <AccountSection id="preferences" title="Preference Options">
        <div className="divide-y divide-line-soft">
          <div className="pb-4">
            <h3 className="mb-2 text-sm font-medium text-ink">Appearance</h3>
            <div className="sm:max-w-xs">
              <ThemeChoice />
            </div>
          </div>
          <div className="py-2">
            <CategoriesSection
              categories={categories}
              isPro={isPro}
              busy={catBusy}
              error={catError}
              onCategoriesChange={setCategories}
              onError={setCatError}
              mutateCategories={mutateCategories}
            />
          </div>
          <div className="py-2">
            <Link href="/offloaded" className="flex min-h-[44px] items-center justify-between text-sm font-medium text-ink hover:text-accent">
              Offloaded items
              <IconChevronRight aria-hidden="true" width={14} height={14} className="text-muted" />
            </Link>
          </div>
          <div className="py-4">
            <h3 className="text-sm font-medium text-ink">Emails</h3>
            <p className="mt-0.5 text-xs text-muted">We only email you when you ask to reset your password.</p>
          </div>
          {autoPhotosAvailable && (
            <div className="py-4">
              <AutoPhotosToggle enabled={user.autoPhotos} onToggle={handleToggleAutoPhotos} />
            </div>
          )}
          <div className="pt-4">
            <DeleteAccount />
          </div>
        </div>
      </AccountSection>

      <p className="text-center text-xs text-muted">
        <LegalLinks />
      </p>

      <ConfirmDialog
        open={confirmCancelSub}
        title="Cancel Pro subscription?"
        message={
          <div className="space-y-2 text-left">
            <p className="text-ink">
              Cancellation finishes on Stripe&apos;s page. Continue there to confirm it.
            </p>
            <p className="font-semibold text-ink text-xs">
              All your data is safely preserved:
            </p>
            <ul className="list-disc pl-5 space-y-1 text-xs text-muted">
              <li>All wishlist items, priorities, and cooldown progress are saved.</li>
              <li>All custom categories and subcategories remain stored.</li>
              <li>Your inventory items, photos, and histories are never removed.</li>
            </ul>
            <p className="text-xs text-muted">
              You can upgrade back to Pro anytime to resume full access.
            </p>
          </div>
        }
        confirmLabel="Continue to Stripe"
        cancelLabel="Keep Pro"
        variant="warn"
        busy={subBusy}
        onConfirm={() => {
          setConfirmCancelSub(false);
          handleSubscribe("free");
        }}
        onCancel={() => setConfirmCancelSub(false)}
      />
    </div>
  );
}
