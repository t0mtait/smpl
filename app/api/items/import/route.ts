import { NextResponse } from "next/server";
import { apiUser } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { scheduleAutoBackup } from "@/lib/backup";
import { parseInventoryCsv } from "@/lib/csv-import";
import { todayIn } from "@/lib/dates";
import { normalizeCategory } from "@/lib/format";
import { MAX_IMPORT_ROWS, parseImportItemsPayload } from "@/lib/validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const user = await apiUser();
  if (!user) {
    return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  }

  let rows: Record<string, unknown>[] = [];

  const contentType = req.headers.get("content-type") || "";

  try {
    if (contentType.includes("multipart/form-data")) {
      const formData = await req.formData();
      const file = formData.get("file") as File | null;
      if (!file) {
        return NextResponse.json({ error: "No file provided" }, { status: 400 });
      }
      const text = await file.text();
      const result = parseInventoryCsv(text);
      if (result.rows.length === 0) {
        return NextResponse.json(
          { error: "No valid rows found in CSV. Please verify column headers." },
          { status: 400 }
        );
      }
      rows = result.rows.map((r) => ({ ...r }) as Record<string, unknown>);
    } else {
      const body = await req.json();
      if (typeof body.csvText === "string") {
        const result = parseInventoryCsv(body.csvText);
        rows = result.rows.map((r) => ({ ...r }) as Record<string, unknown>);
      } else if (Array.isArray(body.items)) {
        rows = (body.items as unknown[]).map((r) => (r ?? {}) as Record<string, unknown>);
      } else {
        return NextResponse.json(
          { error: "Expected either 'items' array, 'csvText' string, or multipart file" },
          { status: 400 }
        );
      }
    }
  } catch (err) {
    return NextResponse.json(
      { error: `Failed to parse import request: ${(err as Error).message}` },
      { status: 400 }
    );
  }

  // A row without a name cannot become an item.
  const named = rows.filter(
    (row) => typeof row.name === "string" && row.name.trim().length > 0
  );

  if (named.length === 0) {
    return NextResponse.json({ error: "No items to import" }, { status: 400 });
  }
  if (named.length > MAX_IMPORT_ROWS) {
    return NextResponse.json(
      { error: `Too many rows (max ${MAX_IMPORT_ROWS} per import)` },
      { status: 400 }
    );
  }

  // Every row goes through the same validator — CSV, pasted text and JSON
  // alike — so a file upload and an API payload can never disagree.
  const parsed = parseImportItemsPayload(named);
  if (!parsed.ok) {
    return NextResponse.json({ error: parsed.error }, { status: 400 });
  }
  const itemsToImport = parsed.items;

  const db = getDb();
  const insertItemStmt = db.prepare(
    `INSERT INTO items (
      owner_id, name, brand, category, subcategory, quality, description, location,
      purchase_date, offloaded_date, purgatory_date, purchase_price, current_value,
      status, last_used_at, use_frequency, photo_path, priority
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  );

  const insertDisposalStmt = db.prepare(
    `INSERT INTO disposals (item_id, disposition, disposed_at, amount, channel, notes)
     VALUES (?, ?, ?, ?, ?, ?)`
  );

  const todayStr = todayIn(user.timezone);
  let importedCount = 0;

  try {
    db.exec("BEGIN");

    for (let i = 0; i < itemsToImport.length; i++) {
      const row = itemsToImport[i];
      const name = row.name || "Untitled item";
      const brand = row.brand || "";
      const category = normalizeCategory(row.category);
      const subcategory = row.subcategory || "";
      const quality = row.quality || "";
      const description = row.description || "";
      const location = row.location || "";
      const status = row.status;
      const purchaseDate = row.purchaseDate ?? null;
      const offloadedDate = row.offloadedDate ?? (status !== "owned" && status !== "purgatory" ? todayStr : null);
      const purgatoryDate = status === "purgatory" ? todayStr : null;
      const purchasePrice = row.purchasePrice ?? null;
      // An unknown value stays unknown. It is never back-filled from the
      // purchase price: "never recorded" and "still worth what I paid" are
      // different facts, and only one of them is true.
      const currentValue = row.currentValue ?? null;
      const useFrequency = row.useFrequency;
      const priority = row.priority;

      const res = insertItemStmt.run(
        user.id,
        name,
        brand,
        category,
        subcategory,
        quality,
        description,
        location,
        purchaseDate,
        offloadedDate,
        purgatoryDate,
        purchasePrice,
        currentValue,
        status,
        null, // last_used_at
        useFrequency,
        null, // photo_path
        priority
      );

      const itemId = Number(res.lastInsertRowid);

      if (["sold", "donated", "disposed", "closed"].includes(status)) {
        const proceeds = row.saleProceeds ?? (status === "sold" ? currentValue : null);
        insertDisposalStmt.run(
          itemId,
          status,
          offloadedDate || todayStr,
          proceeds,
          "Imported",
          description
        );
      }

      importedCount++;
    }

    db.exec("COMMIT");
    scheduleAutoBackup();
  } catch (err) {
    db.exec("ROLLBACK");
    return NextResponse.json(
      { error: `Database error during import: ${(err as Error).message}` },
      { status: 500 }
    );
  }

  return NextResponse.json({
    ok: true,
    count: importedCount,
    message: `Successfully imported ${importedCount} items`,
  });
}
