"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { importBulkCsvPosts, type BulkImportResult } from "@/app/(app)/planner/actions";
import { useToast } from "@/components/Toaster";
import { Badge, ErrorNote, Notice, buttonClass, counted, fieldClass, labelClass, tableClass } from "@/components/ui";
import { SAMPLE_BULK_CSV, parseBulkCsv } from "@/lib/csv-import";
import type { SocialAccount } from "@/lib/geekapi/publishing/types";
import { platformWords } from "@/lib/words";

export function BulkImportButton({
  accounts,
  className = buttonClass.onNavy,
}: {
  accounts: SocialAccount[] | null;
  className?: string;
}) {
  const [open, setOpen] = useState(false);

  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className={className}>
        Import CSV
      </button>
      {open ? <BulkImportDialog accounts={accounts} onClose={() => setOpen(false)} /> : null}
    </>
  );
}

function BulkImportDialog({
  accounts,
  onClose,
}: {
  accounts: SocialAccount[] | null;
  onClose: () => void;
}) {
  const [csvText, setCsvText] = useState("");
  const [autoSchedule, setAutoSchedule] = useState(true);
  const [result, setResult] = useState<BulkImportResult | null>(null);
  const [pending, startTransition] = useTransition();
  const router = useRouter();
  const toast = useToast();

  const parsed = csvText.trim() ? parseBulkCsv(csvText) : null;
  const validRows = parsed ? parsed.rows.filter((r) => r.errors.length === 0) : [];
  const invalidRows = parsed ? parsed.rows.filter((r) => r.errors.length > 0) : [];

  const connectedByPlatform = new Set(
    (accounts ?? []).filter((a) => a.status === "connected").map((a) => a.platform.toLowerCase()),
  );

  const onFileSelected = async (file: File | undefined) => {
    if (!file) return;
    setResult(null);
    const text = await file.text();
    setCsvText(text);
  };

  const onDownloadSample = () => {
    const blob = new Blob([SAMPLE_BULK_CSV], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "bulk-posts-template.csv";
    link.click();
    URL.revokeObjectURL(url);
  };

  const onImport = () => {
    if (validRows.length === 0) return;
    setResult(null);
    startTransition(async () => {
      const answer = await importBulkCsvPosts(
        validRows.map((row) => ({
          rowNumber: row.rowNumber,
          platform: row.platform,
          postType: row.postType,
          caption: row.caption,
          title: row.title,
          linkUrl: row.linkUrl,
          scheduledFor: autoSchedule ? row.scheduledFor : undefined,
          firstComment: row.firstComment,
          utmParams: row.utmParams,
        })),
      );
      setResult(answer);
      if (answer.ok) {
        toast.success(`Imported ${counted(answer.createdCount, "post")}${answer.scheduledCount > 0 ? ` (${answer.scheduledCount} scheduled)` : ""}.`);
        router.refresh();
      }
    });
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Bulk import posts from CSV"
      className="fixed inset-0 z-50 flex items-center justify-center bg-navy/50 p-4 backdrop-blur-xs"
    >
      <div className="flex max-h-[90vh] w-full max-w-4xl flex-col overflow-hidden rounded-xl border border-line bg-white shadow-xl">
        <div className="flex items-center justify-between border-b border-line px-5 py-4">
          <div>
            <h2 className="font-heading text-lg font-bold text-navy">Bulk import posts from CSV</h2>
            <p className="text-xs text-soft">
              Upload up to 100 rows at once. Valid rows are saved as drafts and optionally scheduled onto connected accounts.
            </p>
          </div>
          <button type="button" onClick={onClose} className={buttonClass.quiet}>
            Close
          </button>
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto px-5 py-4">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-dashed border-slate-300 bg-slate-50/70 p-4">
            <div className="space-y-1">
              <label htmlFor="bulk-csv-file" className={labelClass}>
                Choose a .csv file
              </label>
              <input
                id="bulk-csv-file"
                type="file"
                accept=".csv,text/csv"
                onChange={(e) => void onFileSelected(e.currentTarget.files?.[0])}
                className="block text-xs text-navy file:mr-3 file:rounded-md file:border-0 file:bg-navy file:px-3 file:py-1.5 file:text-xs file:font-semibold file:text-white hover:file:bg-navy/90"
              />
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button type="button" onClick={onDownloadSample} className={buttonClass.secondary}>
                Download sample CSV
              </button>
              <button
                type="button"
                onClick={() => {
                  setResult(null);
                  setCsvText(SAMPLE_BULK_CSV);
                }}
                className={buttonClass.quiet}
              >
                Load example rows
              </button>
            </div>
          </div>

          <div className="space-y-1">
            <label htmlFor="bulk-csv-text" className={labelClass}>
              Or paste CSV directly
            </label>
            <textarea
              id="bulk-csv-text"
              rows={5}
              value={csvText}
              onChange={(e) => {
                setResult(null);
                setCsvText(e.currentTarget.value);
              }}
              placeholder="platform,post_type,scheduled_for,title,caption,link_url,first_comment,utm_campaign"
              className={`${fieldClass} font-mono text-xs`}
            />
          </div>

          <label className="flex items-center gap-2 text-xs font-medium text-navy">
            <input
              type="checkbox"
              checked={autoSchedule}
              onChange={(e) => setAutoSchedule(e.currentTarget.checked)}
              className="h-4 w-4 rounded border-field accent-orange"
            />
            Automatically schedule rows that include a future scheduled_for timestamp onto a connected account
          </label>

          {parsed?.headerError ? <ErrorNote message={parsed.headerError} /> : null}

          {parsed && !parsed.headerError ? (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <Badge tone="good">{counted(validRows.length, "valid row")}</Badge>
                {invalidRows.length > 0 ? <Badge tone="bad">{counted(invalidRows.length, "row with error")}</Badge> : null}
              </div>

              <div className="max-h-64 overflow-auto rounded-lg border border-line">
                <table className={`${tableClass.table} min-w-[42rem]`}>
                  <thead>
                    <tr>
                      <th className={tableClass.head}>Row</th>
                      <th className={tableClass.head}>Platform</th>
                      <th className={tableClass.head}>Caption preview</th>
                      <th className={tableClass.head}>Schedule</th>
                      <th className={tableClass.head}>Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {parsed.rows.map((row) => {
                      const hasConnected = connectedByPlatform.has(row.platform);
                      return (
                        <tr key={row.rowNumber} className="last:[&>td]:border-b-0">
                          <td className={tableClass.cell}>#{row.rowNumber}</td>
                          <td className={tableClass.cell}>
                            <Badge tone="neutral">{platformWords(row.platform)}</Badge>
                          </td>
                          <td className={tableClass.cell}>
                            <p className="line-clamp-2 max-w-xs text-xs text-navy">{row.caption || "(blank)"}</p>
                          </td>
                          <td className={tableClass.cell}>
                            {row.scheduledFor ? (
                              <span className="text-xs text-navy">
                                {row.scheduledFor.slice(0, 16).replace("T", " ")} UTC
                                {autoSchedule && !hasConnected ? (
                                  <span className="block text-[11px] text-amber-700">No connected account (saves as draft)</span>
                                ) : null}
                              </span>
                            ) : (
                              <span className="text-xs text-soft">Draft only</span>
                            )}
                          </td>
                          <td className={tableClass.cell}>
                            {row.errors.length === 0 ? (
                              <Badge tone="good">Ready</Badge>
                            ) : (
                              <span className="text-xs text-red-700">{row.errors.join(" ")}</span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          ) : null}

          {result ? (
            result.ok ? (
              <Notice tone="good">
                Imported {counted(result.createdCount, "draft")}
                {result.scheduledCount > 0 ? ` and scheduled ${counted(result.scheduledCount, "post")}` : ""}.
                {result.failures.length > 0 ? ` ${counted(result.failures.length, "row")} could not be imported: ${result.failures.join("; ")}` : ""}
              </Notice>
            ) : (
              <ErrorNote message={result.error} />
            )
          ) : null}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line bg-slate-50/70 px-5 py-3.5">
          <p className="text-xs text-soft">
            Supports linkedin, facebook, instagram, youtube, and google_business.
          </p>
          <div className="flex items-center gap-2">
            <button type="button" onClick={onClose} className={buttonClass.secondary}>
              {result?.ok ? "Done" : "Cancel"}
            </button>
            <button
              type="button"
              onClick={onImport}
              disabled={pending || validRows.length === 0}
              className={buttonClass.primary}
            >
              {pending ? "Importing..." : `Import ${counted(validRows.length, "valid post")}`}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
