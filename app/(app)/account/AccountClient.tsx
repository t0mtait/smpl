"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import type { User } from "@/lib/db";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { setClientCurrency } from "@/lib/format";
import { compressImage } from "@/lib/image-compression";
import ProfileSection, { type ProfilePayload, type ProfileResult } from "./ProfileSection";
import CategoriesSection, { type UserCategoryData } from "./CategoriesSection";
import SubscriptionSection from "./SubscriptionSection";
import PrivacySection from "./PrivacySection";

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
  stripeEnabled?: boolean;
  initialUser: User;
  initialCategories?: UserCategoryData[];
  stats?: AccountStats;
  initialBackup?: unknown;
  /** True when the server has photo-search credentials. */
  autoPhotosAvailable?: boolean;
}

/**
 * The billing interval the account is actually on. A Pro subscriber must never
 * start on "trial": the plan card would then offer them "Switch to Free Trial"
 * (spec 5.2).
 */
function initialIntervalFor(user: User): Interval {
  const interval = user.subscriptionInterval;
  if (interval === "yearly" || interval === "monthly" || interval === "trial") return interval;
  // No interval on file: a Pro account falls back to a paid interval, never the trial.
  return user.plan === "premium" ? "monthly" : "trial";
}

export default function AccountClient({ initialUser, initialCategories = [], stripeEnabled = true, autoPhotosAvailable = false }: AccountClientProps) {
  const router = useRouter();

  const [user, setUser] = useState<User>(initialUser);
  const [categories, setCategories] = useState<UserCategoryData[]>(initialCategories);
  const [catBusy, setCatBusy] = useState(false);
  const [catError, setCatError] = useState<string | null>(null);

  const [profileBusy, setProfileBusy] = useState(false);
  const [avatarBusy, setAvatarBusy] = useState(false);

  const [subInterval, setSubInterval] = useState<Interval>(() => initialIntervalFor(initialUser));
  const [subBusy, setSubBusy] = useState(false);
  const [subMsg, setSubMsg] = useState<{ type: "success" | "error"; text: string } | null>(null);
  const [confirmCancelSub, setConfirmCancelSub] = useState(false);

  // Keep categories in sync with server revalidations
  useEffect(() => {
    if (initialCategories && initialCategories.length > 0) {
      setCategories(initialCategories);
    }
  }, [initialCategories]);

  const isPro = user.plan === "premium";

  // The free trial is only ever offered to an account that is not already on
  // one, so a Pro user is never offered "Switch to Free Trial" (spec 5.2).
  const uiSubInterval: Interval =
    isPro && subInterval === "trial" && user.subscriptionInterval !== "trial"
      ? user.subscriptionInterval === "yearly"
        ? "yearly"
        : "monthly"
      : subInterval;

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

  const handleToggleReminders = async (emailReminders: boolean): Promise<ProfileResult> => {
    try {
      const res = await fetch("/api/user/profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ emailReminders }),
      });
      if (!res.ok) {
        const data = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(data.error || "Failed to update reminders");
      }
      const data = (await res.json()) as { user?: User };
      if (data.user) setUser(data.user);
      router.refresh();
      return { ok: true };
    } catch (err: unknown) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : "Failed to update reminders",
      };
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
    // Self-hosted installs have no billing provider: say so plainly instead of
    // hitting a checkout endpoint that cannot work (spec 2.1).
    if (!stripeEnabled) {
      setSubMsg({
        type: "success",
        text: "Billing isn't configured on this server, so plans can't be changed here. Everything you own stays free on your own install.",
      });
      return;
    }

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
      <ProfileSection
        user={user}
        hasPassword={initialUser.hasPassword !== false}
        profileBusy={profileBusy}
        avatarBusy={avatarBusy}
        onSave={handleSaveProfile}
        onToggleReminders={handleToggleReminders}
        autoPhotosAvailable={autoPhotosAvailable}
        onToggleAutoPhotos={handleToggleAutoPhotos}
        onUploadAvatar={handleUploadAvatar}
        onRemoveAvatar={handleRemoveAvatar}
      >
        <PrivacySection isPro={isPro} />
      </ProfileSection>

      {/* Categories & Membership Side by Side */}
      <div className="grid gap-4 lg:grid-cols-2 items-stretch">
        <CategoriesSection
          categories={categories}
          isPro={isPro}
          busy={catBusy}
          error={catError}
          onCategoriesChange={setCategories}
          onError={setCatError}
          mutateCategories={mutateCategories}
        />
        {/* Membership & Subscription Card */}
        <SubscriptionSection
          user={user}
          isPro={isPro}
          stripeEnabled={stripeEnabled}
          subInterval={uiSubInterval}
          setSubInterval={setSubInterval}
          subBusy={subBusy}
          subMsg={subMsg}
          handleSubscribe={handleSubscribe}
          setConfirmCancelSub={setConfirmCancelSub}
        />
      </div>

      <ConfirmDialog
        open={confirmCancelSub}
        title="Cancel Pro subscription?"
        message={
          <div className="space-y-2 text-left">
            <p className="text-ink">
              Your account will be moved to the Free tier.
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
        confirmLabel="Confirm cancellation"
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
