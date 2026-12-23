import { NextResponse } from "next/server";
import {
  getAvoidedTotals,
  listAvoidedWishlistItems,
  listDecisions,
  listDisposals,
  listItems,
  listUserCategories,
  listWishlist,
} from "@/lib/db";
import { isOffloadedItem } from "@/lib/domain";
import { todayIn } from "@/lib/dates";
import { apiUser } from "@/lib/auth";
import { formatCategory, formatQuarter } from "@/lib/format";
import { createZip } from "@/lib/zip";
import { canDownloadExport, exportKindFromQuery } from "@/lib/account-privacy";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function toCsvCell(val: unknown): string {
  if (val === null || val === undefined) return "";
  const s = String(val);
  if (s.includes(",") || s.includes('"') || s.includes("\n") || s.includes("\r")) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

function toCsv(headers: string[], rows: unknown[][]): string {
  const lines = [
    headers.map(toCsvCell).join(","),
    ...rows.map((row) => row.map(toCsvCell).join(",")),
  ];
  return lines.join("\r\n");
}

export async function GET(req: Request) {
  const user = await apiUser();
  if (!user) return NextResponse.json({ error: "Not signed in" }, { status: 401 });

  const url = new URL(req.url);
  const type = url.searchParams.get("type");
  const format = url.searchParams.get("format");
  const kind = exportKindFromQuery(type, format);
  // A person's own JSON is available on every plan. CSV and the zip stay on Pro.
  if (!canDownloadExport(user.plan, kind)) {
    return NextResponse.json(
      {
        error:
          "Spreadsheets and the zip archive are a Pro feature. Download your data as JSON from Account, on any plan.",
      },
      { status: 403 }
    );
  }
  const dateStr = todayIn(user.timezone);

  const allItems = listItems(user.id);
  const wishlistItems = listWishlist(user.id);
  const userCategories = listUserCategories(user.id);

  // Builders for individual data representations
  const photoUrl = (photoPath: string | null | undefined): string | null => {
    if (!photoPath) return null;
    const name = photoPath.split("/").pop();
    return name ? `/api/photos/${encodeURIComponent(name)}` : null;
  };

  const buildJson = () =>
    JSON.stringify(
      {
        exportedAt: new Date().toISOString(),
        user: { name: user.name, email: user.email, avatarUrl: photoUrl(user.avatarPath) },
        items: allItems,
        wishlist: wishlistItems,
        wishlistAvoided: listAvoidedWishlistItems(user.id),
        avoidedTotals: getAvoidedTotals(user.id),
        decisions: listDecisions(user.id),
        disposals: listDisposals(user.id),
        categories: userCategories,
        photos: allItems
          .filter((i) => i.photoPath)
          .map((i) => ({ itemId: i.id, path: i.photoPath, url: photoUrl(i.photoPath) })),
      },
      null,
      2
    );

  const buildInventoryCsv = () => {
    const owned = allItems.filter((i) => i.status === "owned");
    const headers = [
      "ID",
      "Name",
      "Brand",
      "Category",
      "Subcategory",
      "Quality",
      "Status",
      "Current Value",
      "Purchase Price",
      "Acquired",
      "Offloaded",
      "Usage Frequency",
      "Location",
      "Notes",
    ];
    const rows = owned.map((i) => [
      i.id,
      i.name,
      i.brand || "",
      formatCategory(i.category),
      i.subcategory || "",
      i.quality || "",
      i.status,
      i.currentValue != null ? i.currentValue : "",
      i.purchasePrice != null ? i.purchasePrice : "",
      formatQuarter(i.purchaseDate),
      formatQuarter(i.offloadedDate),
      i.useFrequency,
      i.location || "",
      i.description || "",
    ]);
    return toCsv(headers, rows);
  };

  const buildPurgatoryCsv = () => {
    const purgatory = allItems.filter((i) => i.status === "purgatory");
    const headers = [
      "ID",
      "Name",
      "Brand",
      "Category",
      "Subcategory",
      "Quality",
      "Status",
      "Estimated Value",
      "Purchase Price",
      "Acquired",
      "Location",
      "Notes",
    ];
    const rows = purgatory.map((i) => [
      i.id,
      i.name,
      i.brand || "",
      formatCategory(i.category),
      i.subcategory || "",
      i.quality || "",
      i.status,
      i.currentValue != null ? i.currentValue : "",
      i.purchasePrice != null ? i.purchasePrice : "",
      formatQuarter(i.purchaseDate),
      i.location || "",
      i.description || "",
    ]);
    return toCsv(headers, rows);
  };

  const buildWishlistCsv = () => {
    const headers = [
      "ID",
      "Name",
      "Category",
      "Subcategory",
      "Priority",
      "Price",
      "Cooldown Days",
      "URL",
      "Notes",
      "Created At",
    ];
    const rows = wishlistItems.map((w) => [
      w.id,
      w.name,
      formatCategory(w.category),
      w.subcategory || "",
      w.priority,
      w.price != null ? w.price : "",
      w.cooldownDays,
      w.url || "",
      w.notes || "",
      w.createdAt,
    ]);
    return toCsv(headers, rows);
  };

  const buildOffloadedCsv = () => {
    const offloaded = allItems.filter(isOffloadedItem);
    const headers = [
      "ID",
      "Name",
      "Brand",
      "Category",
      "Subcategory",
      "Quality",
      "Status",
      "Return Amount",
      "Purchase Price",
      "Acquired",
      "Offloaded",
      "Location",
      "Notes",
    ];
    const rows = offloaded.map((i) => [
      i.id,
      i.name,
      i.brand || "",
      formatCategory(i.category),
      i.subcategory || "",
      i.quality || "",
      i.status,
      i.disposalAmount != null ? i.disposalAmount : "",
      i.purchasePrice != null ? i.purchasePrice : "",
      formatQuarter(i.purchaseDate),
      formatQuarter(i.offloadedDate),
      i.location || "",
      i.description || "",
    ]);
    return toCsv(headers, rows);
  };

  const buildAllItemsCsv = () => {
    const headers = [
      "ID",
      "Name",
      "Brand",
      "Category",
      "Subcategory",
      "Quality",
      "Status",
      "Value",
      "Purchase Price",
      "Acquired",
      "Offloaded",
      "Frequency",
      "Location",
      "Notes",
    ];
    const rows = allItems.map((i) => [
      i.id,
      i.name,
      i.brand || "",
      formatCategory(i.category),
      i.subcategory || "",
      i.quality || "",
      i.status,
      i.currentValue != null ? i.currentValue : "",
      i.purchasePrice != null ? i.purchasePrice : "",
      formatQuarter(i.purchaseDate),
      formatQuarter(i.offloadedDate),
      i.useFrequency,
      i.location || "",
      i.description || "",
    ]);
    return toCsv(headers, rows);
  };

  // If specific single-file download is explicitly requested
  if (type === "json" || format === "json") {
    return new NextResponse(buildJson(), {
      status: 200,
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        "Content-Disposition": `attachment; filename="smpl-backup-${dateStr}.json"`,
        "Cache-Control": "no-store",
      },
    });
  }

  if (type === "inventory") {
    return new NextResponse(buildInventoryCsv(), {
      status: 200,
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="smpl-inventory-${dateStr}.csv"`,
        "Cache-Control": "no-store",
      },
    });
  }

  if (type === "purgatory") {
    return new NextResponse(buildPurgatoryCsv(), {
      status: 200,
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="smpl-purgatory-${dateStr}.csv"`,
        "Cache-Control": "no-store",
      },
    });
  }

  if (type === "wishlist") {
    return new NextResponse(buildWishlistCsv(), {
      status: 200,
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="smpl-wishlist-${dateStr}.csv"`,
        "Cache-Control": "no-store",
      },
    });
  }

  if (type === "offloaded") {
    return new NextResponse(buildOffloadedCsv(), {
      status: 200,
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="smpl-offloaded-${dateStr}.csv"`,
        "Cache-Control": "no-store",
      },
    });
  }

  if (type === "all-items") {
    return new NextResponse(buildAllItemsCsv(), {
      status: 200,
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="smpl-all-items-${dateStr}.csv"`,
        "Cache-Control": "no-store",
      },
    });
  }

  // Default: download zip archive containing all CSVs and JSON inside a folder
  const folder = `smpl-export-${dateStr}`;
  const zipBuffer = createZip([
    { name: `${folder}/inventory.csv`, data: buildInventoryCsv() },
    { name: `${folder}/purgatory.csv`, data: buildPurgatoryCsv() },
    { name: `${folder}/offloaded.csv`, data: buildOffloadedCsv() },
    { name: `${folder}/wishlist.csv`, data: buildWishlistCsv() },
    { name: `${folder}/all-items.csv`, data: buildAllItemsCsv() },
    { name: `${folder}/backup.json`, data: buildJson() },
  ]);

  return new NextResponse(new Uint8Array(zipBuffer), {
    status: 200,
    headers: {
      "Content-Type": "application/zip",
      "Content-Disposition": `attachment; filename="smpl-export-${dateStr}.zip"`,
      "Cache-Control": "no-store",
    },
  });
}
