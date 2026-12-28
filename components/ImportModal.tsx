"use client";

import { useState, useRef } from "react";
import { parseInventoryCsv, SAMPLE_CSV_TEMPLATE, type ParsedCsvRow } from "@/lib/csv-import";
import { formatCategory, formatMoney } from "@/lib/format";
import { IconBox, IconCheck, IconExport, IconPlus, IconWarning, IconX } from "./icons";

interface ImportModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: () => void;
}

export function ImportModal({ isOpen, onClose, onSuccess }: ImportModalProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [activeTab, setActiveTab] = useState<"file" | "paste">("file");
  const [csvText, setCsvText] = useState("");
  const [fileName, setFileName] = useState<string | null>(null);
  const [parsedRows, setParsedRows] = useState<ParsedCsvRow[]>([]);
  const [parseWarnings, setParseWarnings] = useState<string[]>([]);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successCount, setSuccessCount] = useState<number | null>(null);
  const [dragActive, setDragActive] = useState(false);

  if (!isOpen) return null;

  const handleTextChange = (text: string) => {
    setCsvText(text);
    setError(null);
    if (!text.trim()) {
      setParsedRows([]);
      setParseWarnings([]);
      return;
    }
    const result = parseInventoryCsv(text);
    setParsedRows(result.rows);
    setParseWarnings(result.warnings);
  };

  const readFile = (file: File) => {
    if (/\.json$/i.test(file.name)) {
      setError("To restore a JSON export, use “Restore from JSON” under Your data in Account.");
      return;
    }
    const looksLikeCsv =
      /\.(csv|txt)$/i.test(file.name) || file.type === "text/csv" || file.type === "text/plain";
    if (!looksLikeCsv) {
      setError("Please choose a .csv or .txt file.");
      return;
    }
    setFileName(file.name);
    setError(null);
    const reader = new FileReader();
    reader.onload = (event) => {
      const text = event.target?.result as string;
      setCsvText(text);
      const result = parseInventoryCsv(text);
      setParsedRows(result.rows);
      setParseWarnings(result.warnings);
    };
    reader.onerror = () => {
      setError("Failed to read the selected file.");
    };
    reader.readAsText(file);
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) readFile(file);
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragActive(false);
    const file = e.dataTransfer.files?.[0];
    if (file) readFile(file);
  };

  const handleDownloadTemplate = () => {
    const blob = new Blob([SAMPLE_CSV_TEMPLATE], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.setAttribute("download", "smpl-inventory-template.csv");
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const handleImport = async () => {
    if (parsedRows.length === 0) return;
    setIsSubmitting(true);
    setError(null);

    try {
      const res = await fetch("/api/items/import", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ items: parsedRows }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Failed to import items");
      }

      setSuccessCount(data.count);
      setTimeout(() => {
        onSuccess();
        onClose();
      }, 1200);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="import-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4 overflow-y-auto"
      onClick={onClose}
    >
      <div
        className="card relative w-full max-w-2xl bg-paper dark:bg-shell border border-line shadow-2xl p-6 sm:p-7 max-h-[90vh] flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-start justify-between pb-4 border-b border-line-soft">
          <div>
            <div className="flex items-center gap-2">
              <span className="flex h-6 w-6 items-center justify-center rounded-md bg-wash text-accent">
                <IconExport width={15} height={15} className="rotate-180" />
              </span>
              <p className="eyebrow">Data Onboarding</p>
            </div>
            <h2 id="import-title" className="display text-2xl sm:text-3xl mt-1 text-ink">
              Import items from spreadsheet
            </h2>
            <p className="text-xs sm:text-sm text-muted mt-0.5">
              Easily migrate your existing inventory from Notion, Excel, Google Sheets, or CSV.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-muted hover:bg-wash hover:text-ink transition-colors"
            title="Close dialog"
          >
            <IconX width={20} height={20} />
          </button>
        </div>

        {/* Success Alert */}
        {successCount !== null ? (
          <div className="py-12 flex flex-col items-center justify-center text-center space-y-3">
            <span className="flex h-12 w-12 items-center justify-center rounded-full bg-accent/15 text-accent animate-bounce">
              <IconCheck width={24} height={24} />
            </span>
            <h3 className="text-lg font-semibold text-ink">
              Successfully imported {successCount} item{successCount === 1 ? "" : "s"}!
            </h3>
            <p className="text-sm text-muted">Refreshing your inventory...</p>
          </div>
        ) : (
          <div className="flex-1 overflow-y-auto space-y-5 py-4">
            {/* Tabs */}
            <div className="flex items-center justify-between">
              <div className="flex rounded-lg bg-wash p-1 text-xs font-medium">
                <button
                  type="button"
                  onClick={() => setActiveTab("file")}
                  className={`px-3 py-1.5 rounded-md transition-colors ${
                    activeTab === "file"
                      ? "bg-paper dark:bg-shell text-ink shadow-sm font-semibold"
                      : "text-muted hover:text-ink"
                  }`}
                >
                  Upload CSV File
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab("paste")}
                  className={`px-3 py-1.5 rounded-md transition-colors ${
                    activeTab === "paste"
                      ? "bg-paper dark:bg-shell text-ink shadow-sm font-semibold"
                      : "text-muted hover:text-ink"
                  }`}
                >
                  Paste CSV Text
                </button>
              </div>

              <button
                type="button"
                onClick={handleDownloadTemplate}
                className="text-xs font-medium text-accent hover:underline flex items-center gap-1"
              >
                Download CSV template
              </button>
            </div>

            {/* Tab: Upload File */}
            {activeTab === "file" ? (
              <div
                onClick={() => fileInputRef.current?.click()}
                onDragEnter={(e) => {
                  e.preventDefault();
                  setDragActive(true);
                }}
                onDragOver={(e) => {
                  e.preventDefault();
                  setDragActive(true);
                }}
                onDragLeave={(e) => {
                  e.preventDefault();
                  setDragActive(false);
                }}
                onDrop={handleDrop}
                className={`border-2 border-dashed rounded-xl p-8 flex flex-col items-center justify-center text-center cursor-pointer transition-colors ${
                  dragActive
                    ? "border-accent bg-accent-soft/40"
                    : "border-line-soft hover:border-accent/60 bg-wash/30 hover:bg-wash/70"
                }`}
              >
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".json,.csv,text/csv,text/plain"
                  className="hidden"
                  onChange={handleFileChange}
                />
                <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-wash text-ink-soft mb-2">
                  <IconBox width={20} height={20} />
                </span>
                <p className="text-sm font-medium text-ink">
                  {fileName ? fileName : "Click to choose a CSV file, or drag and drop"}
                </p>
                <p className="text-xs text-muted mt-1">
                  Supports columns: Name, Brand, Category, Value, Purchase Price, Location, Notes.
                  A blank Value stays unknown. It is not copied from the purchase price. 0 means free.
                </p>
              </div>
            ) : (
              <div>
                <textarea
                  className="input font-mono text-xs w-full h-36 resize-y"
                  placeholder="Paste comma, semicolon, or tab-delimited spreadsheet rows here..."
                  value={csvText}
                  onChange={(e) => handleTextChange(e.target.value)}
                />
              </div>
            )}

            {/* Error banner */}
            {error && (
              <div className="card border-danger-line bg-danger-soft p-3 text-xs sm:text-sm text-danger flex items-center gap-2">
                <IconWarning width={16} height={16} className="shrink-0" />
                <span>{error}</span>
              </div>
            )}

            {/* Parse Warnings */}
            {parseWarnings.length > 0 && (
              <div className="text-xs text-clay bg-clay-soft/40 p-2.5 rounded-lg">
                {parseWarnings.map((w, i) => (
                  <p key={i}>⚠️ {w}</p>
                ))}
              </div>
            )}

            {/* Preview Section */}
            {parsedRows.length > 0 && (
              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs text-muted">
                  <span className="font-semibold text-ink">
                    Detected {parsedRows.length} item{parsedRows.length === 1 ? "" : "s"} ready to import
                  </span>
                  <span>Previewing first {Math.min(parsedRows.length, 5)} rows</span>
                </div>

                <div className="border border-line-soft rounded-lg text-xs max-h-48 overflow-y-auto">
                  <table className="w-full table-fixed break-words text-left border-collapse">
                    <thead className="bg-wash border-b border-line-soft text-muted font-medium">
                      <tr>
                        <th className="w-2/5 px-3 py-1.5">Name</th>
                        <th className="px-3 py-1.5">Category</th>
                        <th className="px-3 py-1.5">Value</th>
                        <th className="hidden px-3 py-1.5 sm:table-cell">Status</th>
                        <th className="hidden px-3 py-1.5 sm:table-cell">Location</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-line-soft">
                      {parsedRows.slice(0, 5).map((row, idx) => (
                        <tr key={idx} className="hover:bg-wash/40">
                          <td className="px-3 py-1.5 font-medium text-ink">
                            {row.name}
                            {row.brand && <span className="text-muted ml-1 text-[11px]">({row.brand})</span>}
                          </td>
                          <td className="px-3 py-1.5 text-muted">{formatCategory(row.category)}</td>
                          <td className="px-3 py-1.5 text-ink">
                            {row.currentValue !== null ? formatMoney(row.currentValue) : "—"}
                          </td>
                          <td className="hidden px-3 py-1.5 capitalize text-muted sm:table-cell">{row.status}</td>
                          <td className="hidden px-3 py-1.5 text-muted sm:table-cell">{row.location || "—"}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {/* Actions */}
            <div className="flex items-center justify-end gap-3 pt-4 border-t border-line-soft">
              <button
                type="button"
                onClick={onClose}
                disabled={isSubmitting}
                className="btn-secondary text-xs sm:text-sm"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleImport}
                disabled={isSubmitting || parsedRows.length === 0}
                className="btn-primary text-xs sm:text-sm flex items-center gap-1.5"
              >
                {isSubmitting ? (
                  "Importing..."
                ) : (
                  <>
                    <IconPlus width={15} height={15} />
                    Import {parsedRows.length > 0 ? `${parsedRows.length} items` : ""}
                  </>
                )}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
