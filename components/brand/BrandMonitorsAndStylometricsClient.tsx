"use client";

import { useActionState, useState, useTransition } from "react";
import { Time } from "@/components/Time";
import { useToast } from "@/components/Toaster";
import { Badge, ErrorNote, Notice, Panel, buttonClass, counted, fieldClass, labelClass, tableClass } from "@/components/ui";
import {
  BRAND_MONITOR_CADENCES,
  BRAND_MONITOR_KINDS,
  MAX_ACTIVE_BRAND_MONITORS,
  brandMonitorCadenceLabel,
  brandMonitorKindLabel,
  parseBrandStylometrics,
  type BrandMonitor,
  type BrandProfile,
} from "@/lib/geekapi/brand-types";
import { canManageBrandBrain, roleLabel } from "@/lib/geekapi/team-types";

export type BrandActionResult = { ok: true; message?: string } | { ok: false; error: string };

export function BrandStylometricsSection({
  profile,
  role,
  onRefresh,
}: {
  profile: BrandProfile | null;
  role: string;
  onRefresh: (previous: BrandActionResult | null, form: FormData) => Promise<BrandActionResult>;
}) {
  const editable = canManageBrandBrain(role);
  const toast = useToast();
  const stylometrics = parseBrandStylometrics(profile?.stylometricsJson);

  const [result, submit, pending] = useActionState(async (prev: BrandActionResult | null, form: FormData) => {
    const answer = await onRefresh(prev, form);
    if (answer.ok) toast.success(answer.message ?? "Stylometrics refreshed.");
    return answer;
  }, null);

  return (
    <Panel
      title="Quantified brand voice stylometrics"
      help="Measured deterministically from typed crawl blocks (zero LLM arithmetic). Refreshes automatically when a linked brand site crawl finishes indexing, or on demand from any crawl run ID."
    >
      <div className="space-y-5">
        {stylometrics ? (
          <>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <div className="border border-line bg-ground p-3.5">
                <div className="text-xs font-semibold uppercase tracking-wide text-soft">Reading grade (FK)</div>
                <div className="mt-1 font-heading text-2xl font-bold text-navy">{stylometrics.fleschKincaidGrade.toFixed(2)}</div>
                <div className="mt-0.5 text-xs text-soft">
                  {counted(stylometrics.pageCount, "page")}, {stylometrics.wordCount.toLocaleString("en-US")} words
                </div>
              </div>
              <div className="border border-line bg-ground p-3.5">
                <div className="text-xs font-semibold uppercase tracking-wide text-soft">Avg sentence length</div>
                <div className="mt-1 font-heading text-2xl font-bold text-navy">{stylometrics.avgSentenceWords.toFixed(1)} words</div>
                <div className="mt-0.5 text-xs text-soft">
                  Std dev {stylometrics.stdDevSentenceWords.toFixed(1)} across {stylometrics.sentenceCount.toLocaleString("en-US")} sentences
                </div>
              </div>
              <div className="border border-line bg-ground p-3.5">
                <div className="text-xs font-semibold uppercase tracking-wide text-soft">Avg paragraph length</div>
                <div className="mt-1 font-heading text-2xl font-bold text-navy">{stylometrics.avgParagraphWords.toFixed(1)} words</div>
                <div className="mt-0.5 text-xs text-soft">
                  First-person ratio {(stylometrics.firstPersonRatio * 100).toFixed(1)}%
                </div>
              </div>
              <div className="border border-line bg-ground p-3.5">
                <div className="text-xs font-semibold uppercase tracking-wide text-soft">Tone ratios</div>
                <div className="mt-1 text-sm font-semibold text-navy">
                  {stylometrics.contractionRatePer100Words.toFixed(1)} contractions / 100w
                </div>
                <div className="mt-0.5 text-xs text-soft">
                  {stylometrics.exclamationRatePer100Sentences.toFixed(1)}! and {stylometrics.questionRatePer100Sentences.toFixed(1)}? / 100s ({stylometrics.emojiCount} emoji)
                </div>
              </div>
            </div>

            <div className="space-y-2">
              <div className="text-xs font-semibold uppercase tracking-wide text-soft">Top domain bigrams</div>
              {stylometrics.topBigrams.length === 0 ? (
                <p className="m-0 text-xs text-soft">No recurring stopword-filtered domain bigrams found yet.</p>
              ) : (
                <div className="flex flex-wrap gap-1.5">
                  {stylometrics.topBigrams.map((bg) => (
                    <span
                      key={bg.phrase}
                      className="inline-flex items-center gap-1 rounded-[3px] border border-line bg-white px-2.5 py-1 text-xs text-navy"
                    >
                      <span className="font-semibold">{bg.phrase}</span>
                      <span className="font-mono text-soft">({bg.count})</span>
                    </span>
                  ))}
                </div>
              )}
            </div>

            <div className="text-xs text-soft">
              Computed from crawl run <code className="font-mono text-navy">{stylometrics.computedFromRunId}</code> on{" "}
              <Time value={stylometrics.computedAtUtc} />.
            </div>
          </>
        ) : (
          <Notice tone="info">
            No stylometric brand voice profile computed yet. Enter a completed crawl run ID below or connect a brand site monitor to refresh automatically.
          </Notice>
        )}

        {editable ? (
          <form action={submit} className="flex flex-wrap items-end gap-3 border-t border-line pt-4">
            <div className="min-w-[260px] flex-1 space-y-1">
              <label htmlFor="stylometrics-crawl-run-id" className={labelClass}>
                Crawl run ID (MongoDB)
              </label>
              <input
                id="stylometrics-crawl-run-id"
                name="crawlRunId"
                required
                defaultValue={profile?.brandSiteCrawlRunId ?? stylometrics?.computedFromRunId ?? ""}
                placeholder="00000000-0000-0000-0000-000000000000"
                className={`${fieldClass} font-mono text-sm`}
              />
            </div>
            <button type="submit" disabled={pending} className={buttonClass.secondary}>
              {pending ? "Refreshing..." : "Refresh from Crawl"}
            </button>
          </form>
        ) : (
          <p className="m-0 text-xs text-soft">
            Signed in as {roleLabel(role)}. Only workspace owners and admins can refresh stylometrics from a crawl.
          </p>
        )}

        {result && !result.ok ? <ErrorNote message={result.error} /> : null}
      </div>
    </Panel>
  );
}

function BrandMonitorRow({
  monitor,
  editable,
  onCrawlNow,
  onRemove,
}: {
  monitor: BrandMonitor;
  editable: boolean;
  onCrawlNow: (monitorId: string) => Promise<BrandActionResult>;
  onRemove: (monitorId: string) => Promise<BrandActionResult>;
}) {
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, startTransition] = useTransition();
  const toast = useToast();

  const triggerCrawl = () =>
    startTransition(async () => {
      setError(null);
      const answer = await onCrawlNow(monitor.id);
      if (answer.ok) toast.success(answer.message ?? "Crawl wake sent.");
      else setError(answer.error);
    });

  const confirmDelete = () =>
    startTransition(async () => {
      setError(null);
      const answer = await onRemove(monitor.id);
      if (answer.ok) toast.success(answer.message ?? "Monitor removed.");
      else setError(answer.error);
      setConfirming(false);
    });

  return (
    <tr className="last:[&>td]:border-b-0">
      <td className={tableClass.cell}>
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="font-semibold text-navy">{monitor.label}</span>
          <Badge tone={monitor.kind === "brand_site" ? "good" : "neutral"}>{brandMonitorKindLabel(monitor.kind)}</Badge>
        </div>
        <div className="mt-1 break-all font-mono text-xs text-soft">{monitor.seedUrl}</div>
      </td>
      <td className={tableClass.cell}>
        <Badge tone="neutral">{brandMonitorCadenceLabel(monitor.cadence)}</Badge>
      </td>
      <td className={tableClass.cell}>
        {monitor.lastCrawledAt ? (
          <span className="text-xs text-navy">
            <Time value={monitor.lastCrawledAt} />
          </span>
        ) : (
          <span className="text-xs text-soft">Never crawled</span>
        )}
      </td>
      <td className={`${tableClass.cell} text-right`}>
        {editable ? (
          <div className="flex flex-wrap justify-end gap-2">
            <button type="button" onClick={triggerCrawl} disabled={busy} className={buttonClass.secondary}>
              {busy ? "Working..." : "Crawl Now"}
            </button>
            {confirming ? (
              <>
                <button type="button" onClick={confirmDelete} disabled={busy} className={buttonClass.danger}>
                  Confirm delete
                </button>
                <button type="button" onClick={() => setConfirming(false)} className={buttonClass.quiet}>
                  Keep
                </button>
              </>
            ) : (
              <button type="button" onClick={() => setConfirming(true)} disabled={busy} className={buttonClass.danger}>
                Delete
              </button>
            )}
          </div>
        ) : (
          <span className="text-xs text-soft">Read only</span>
        )}
        {error ? (
          <div className="mt-2 text-left">
            <ErrorNote message={error} />
          </div>
        ) : null}
      </td>
    </tr>
  );
}

export function BrandMonitorsSection({
  monitors,
  role,
  onAddMonitor,
  onRemoveMonitor,
  onCrawlMonitorNow,
}: {
  monitors: BrandMonitor[];
  role: string;
  onAddMonitor: (previous: BrandActionResult | null, form: FormData) => Promise<BrandActionResult>;
  onRemoveMonitor: (monitorId: string) => Promise<BrandActionResult>;
  onCrawlMonitorNow: (monitorId: string) => Promise<BrandActionResult>;
}) {
  const editable = canManageBrandBrain(role);
  const [formKey, setFormKey] = useState(0);
  const toast = useToast();

  const activeCount = monitors.filter((m) => m.isActive).length;
  const atCap = activeCount >= MAX_ACTIVE_BRAND_MONITORS;

  const [result, submit, pending] = useActionState(async (prev: BrandActionResult | null, form: FormData) => {
    const answer = await onAddMonitor(prev, form);
    if (answer.ok) {
      toast.success(answer.message ?? "Monitor added.");
      setFormKey((n) => n + 1);
    }
    return answer;
  }, null);

  return (
    <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_380px]">
      <Panel
        title={`Brand and competitor domain monitors (${activeCount} / ${MAX_ACTIVE_BRAND_MONITORS})`}
        flush
      >
        {monitors.length === 0 ? (
          <div className="p-5">
            <Notice tone="info">
              No domain monitors registered yet. Add your brand website and up to {MAX_ACTIVE_BRAND_MONITORS} total active domains to wake Geek-Crawler-v2 on demand or on schedule.
            </Notice>
          </div>
        ) : (
          <table className={`${tableClass.table} min-w-[38rem]`}>
            <thead>
              <tr>
                <th className={tableClass.head}>Domain</th>
                <th className={tableClass.head}>Cadence</th>
                <th className={tableClass.head}>Last crawl</th>
                <th className={tableClass.head}>
                  <span className="sr-only">Actions</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {monitors.map((monitor) => (
                <BrandMonitorRow
                  key={monitor.id}
                  monitor={monitor}
                  editable={editable}
                  onCrawlNow={onCrawlMonitorNow}
                  onRemove={onRemoveMonitor}
                />
              ))}
            </tbody>
          </table>
        )}
      </Panel>

      <Panel
        title="Add a domain monitor"
        help="Every seed URL is validated against SSRF rules. Crawl Now sends a live WakeCrawlSchedule event over SignalR (zero polling)."
      >
        {!editable ? (
          <Notice tone="info">Signed in as {roleLabel(role)}. Only workspace owners and admins can add or trigger domain monitors.</Notice>
        ) : atCap ? (
          <Notice tone="warn">
            This workspace already holds the maximum of {MAX_ACTIVE_BRAND_MONITORS} active domain monitors. Remove one before adding another.
          </Notice>
        ) : (
          <form key={formKey} action={submit} className="space-y-3.5">
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <label htmlFor="monitor-kind" className={labelClass}>
                  Monitor kind
                </label>
                <select id="monitor-kind" name="kind" defaultValue="brand_site" className={fieldClass}>
                  {BRAND_MONITOR_KINDS.map((k) => (
                    <option key={k} value={k}>
                      {brandMonitorKindLabel(k)}
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1">
                <label htmlFor="monitor-cadence" className={labelClass}>
                  Cadence
                </label>
                <select id="monitor-cadence" name="cadence" defaultValue="weekly" className={fieldClass}>
                  {BRAND_MONITOR_CADENCES.map((c) => (
                    <option key={c} value={c}>
                      {brandMonitorCadenceLabel(c)}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div className="space-y-1">
              <label htmlFor="monitor-label" className={labelClass}>
                Label
              </label>
              <input
                id="monitor-label"
                name="label"
                required
                maxLength={120}
                placeholder="Primary site or competitor name"
                className={fieldClass}
              />
            </div>
            <div className="space-y-1">
              <label htmlFor="monitor-seed-url" className={labelClass}>
                Seed URL
              </label>
              <input
                id="monitor-seed-url"
                name="seedUrl"
                type="url"
                required
                maxLength={1000}
                placeholder="https://example.com"
                className={`${fieldClass} font-mono text-sm`}
              />
            </div>
            {result && !result.ok ? <ErrorNote message={result.error} /> : null}
            <button type="submit" disabled={pending} className={buttonClass.primary}>
              {pending ? "Adding..." : "Add domain monitor"}
            </button>
          </form>
        )}
      </Panel>
    </div>
  );
}
