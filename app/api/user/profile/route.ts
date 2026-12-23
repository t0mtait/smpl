import { NextResponse } from "next/server";
import {
  deleteOtherSessions,
  deletePasswordResets,
  getUserByEmail,
  getUserById,
  listItems,
  listWishlist,
  updateUserProfile,
  withTransaction,
} from "@/lib/db";
import { apiUser, currentSessionHash, hashPassword, verifyPassword } from "@/lib/auth";
import { isOffloadedItem } from "@/lib/domain";
import { isValidTimezone } from "@/lib/dates";
import { parseEmail } from "@/lib/validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const user = await apiUser();
  if (!user) return NextResponse.json({ error: "Not signed in" }, { status: 401 });

  const freshUser = getUserById(user.id);
  if (!freshUser) return NextResponse.json({ error: "User not found" }, { status: 404 });

  const items = listItems(user.id);
  const wishlist = listWishlist(user.id);

  const ownedCount = items.filter((i) => i.status === "owned").length;
  const purgatoryCount = items.filter((i) => i.status === "purgatory").length;
  const offloadedCount = items.filter(isOffloadedItem).length;

  return NextResponse.json({
    user: freshUser,
    stats: {
      totalItems: items.length,
      ownedCount,
      purgatoryCount,
      offloadedCount,
      wishlistCount: wishlist.length,
    },
  });
}

export async function PATCH(req: Request) {
  const user = await apiUser();
  if (!user) return NextResponse.json({ error: "Not signed in" }, { status: 401 });

  let body: Record<string, unknown>;
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const patch: { name?: string; email?: string; passwordHash?: string; currency?: string; timezone?: string; autoPhotos?: boolean } = {};

  if (typeof body.name === "string") {
    patch.name = body.name.trim();
  }

  if (typeof body.currency === "string" && /^[A-Za-z]{3}$/.test(body.currency.trim())) {
    patch.currency = body.currency.trim().toUpperCase();
  }

  if (body.timezone !== undefined) {
    if (typeof body.timezone !== "string" || !isValidTimezone(body.timezone)) {
      return NextResponse.json({ error: "Unknown timezone" }, { status: 400 });
    }
    patch.timezone = body.timezone;
  }

  if (typeof body.autoPhotos === "boolean") {
    patch.autoPhotos = body.autoPhotos;
  }

  const currentPassword = typeof body.currentPassword === "string" ? body.currentPassword : "";
  const newPassword = typeof body.newPassword === "string" ? body.newPassword : "";
  const fullUser = getUserByEmail(user.email);
  // OAuth-only accounts have no password yet: they may set their first one
  // without a "current password".
  const hasPassword = Boolean(fullUser?.passwordHash);

  if (typeof body.email === "string" && body.email.trim()) {
    const newEmail = parseEmail(body.email);
    if (!newEmail) {
      return NextResponse.json({ error: "Enter a valid email address" }, { status: 400 });
    }
    if (newEmail !== user.email.toLowerCase()) {
      const existing = getUserByEmail(newEmail);
      if (existing && existing.id !== user.id) {
        return NextResponse.json({ error: "Email already in use" }, { status: 409 });
      }
      // Changing the sign-in email on a password account needs the password.
      if (hasPassword && (!currentPassword || !verifyPassword(currentPassword, fullUser!.passwordHash))) {
        return NextResponse.json(
          { error: "Enter your current password to change your email" },
          { status: 400 }
        );
      }
      patch.email = newEmail;
    }
  }

  if (newPassword) {
    if (newPassword.length < 8) {
      return NextResponse.json(
        { error: "New password must be at least 8 characters" },
        { status: 400 }
      );
    }
    if (!fullUser) {
      return NextResponse.json({ error: "User not found" }, { status: 404 });
    }
    if (hasPassword && !verifyPassword(currentPassword, fullUser.passwordHash)) {
      return NextResponse.json(
        { error: "Current password is required and was incorrect" },
        { status: 400 }
      );
    }
    patch.passwordHash = hashPassword(newPassword);
  }

  const keep = patch.passwordHash ? await currentSessionHash() : null;
  const updated = withTransaction(() => {
    const result = updateUserProfile(user.id, patch);
    if (patch.passwordHash) {
      deleteOtherSessions(user.id, keep);
      deletePasswordResets(user.id);
    }
    return result;
  });
  return NextResponse.json({ user: updated });
}
