import { NextResponse } from "next/server";
import { apiUser } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { scheduleAutoBackup } from "@/lib/backup";
import { parseInventoryCsv, type ParsedCsvRow } from "@/lib/csv-import";
import { today } from "@/lib/dates";
import { normalizeCategory } from "@/lib/format";
import { MAX_IMPORT_ROWS, parseImportItemsPayload } from "@/lib/validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const user = await apiUser();
  if (!user) {
    return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  }

  let itemsToImport: ParsedCsvRow[] = [];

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
      itemsToImport = result.rows;
    } else {
      const body = await req.json();
      if (typeof body.csvText === "string") {
        const result = parseInventoryCsv(body.csvText);
        itemsToImport = result.rows;
      } else if (Array.isArray(body.items)) {
        const parsed = parseImportItemsPayload(body.items);
        if (!parsed.ok) {
          return NextResponse.json({ error: parsed.error }, { status: 400 });
        }
        itemsToImport = parsed.items as unknown as ParsedCsvRow[];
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

  if (itemsToImport.length === 0) {
    return NextResponse.json({ error: "No items to import" }, { status: 400 });
  }
  if (itemsToImport.length > MAX_IMPORT_ROWS) {
    return NextResponse.json(
      { error: `Too many rows (max ${MAX_IMPORT_ROWS} per import)` },
      { status: 400 }
    );
  }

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

  const todayStr = today();
  let importedCount = 0;

  try {
    db.exec("BEGIN");

    for (const row of itemsToImport) {
      const name = (row.name || "Untitled item").trim();
      const brand = (row.brand || "").trim();
      const category = normalizeCategory(row.category);
      const subcategory = (row.subcategory || "").trim();
      const quality = (row.quality || "").trim();
      const description = (row.description || "").trim();
      const location = (row.location || "").trim();
      const status = row.status || "owned";
      const purchaseDate = row.purchaseDate || null;
      const offloadedDate = row.offloadedDate || (status !== "owned" && status !== "purgatory" ? todayStr : null);
      const purgatoryDate = status === "purgatory" ? todayStr : null;
      const purchasePrice = row.purchasePrice ?? null;
      const currentValue = row.currentValue ?? purchasePrice;
      const useFrequency = row.useFrequency || "monthly";
      const priority = row.priority || "auto";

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
