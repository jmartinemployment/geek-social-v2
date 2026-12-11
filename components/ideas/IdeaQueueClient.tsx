"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Time } from "@/components/Time";
import { Badge, ErrorNote, Notice, Panel, buttonClass, counted } from "@/components/ui";
import {
  digestStatusLabel,
  digestTriggerLabel,
  formatEvidenceHost,
  ideaFormatLabel,
  ideaStatusLabel,
  ideaUrgencyLabel,
  type ContentIdea,
  type ContentIdeaUrgency,
  type ListeningDigest,
} from "@/lib/geekapi/publishing/ideas-types";
import { canEditDrafts, roleLabel } from "@/lib/geekapi/team-types";

export type IdeaActionResult = { ok: true; message?: string } | { ok: false; error: string };
export type PromoteActionResult =
  | { ok: true; runId: string; message?: string }
  | { ok: false; error: string };

export interface IdeaQueueActions {
  onGenerateNow: () => Promise<IdeaActionResult>;
  onPromote: (ideaId: string) => Promise<PromoteActionResult>;
  onUpdateStatus: (ideaId: string, status: "new" | "dismissed" | "archived") => Promise<IdeaActionResult>;
  onNavigateToRun?: (runId: string) => void;
}

type FilterTab = "new" | "queued_for_run" | "dismissed";

function urgencyTone(urgency: ContentIdeaUrgency): "bad" | "warn" | "good" {
  switch (urgency) {
    case "breaking":
      return "bad";
    case "weekly":
      return "warn";
    case "evergreen":
      return "good";
  }
}

function digestTone(status: ListeningDigest["status"]): "good" | "warn" | "neutral" | "bad" {
  switch (status) {
    case "completed":
      return "good";
    case "blocked_policy":
      return "warn";
    case "no_signals":
      return "neutral";
    case "failed":
      return "bad";
  }
}

export function IdeaQueueWithRouter({
  ideas,
  digests,
  role,
  actions,
}: {
  ideas: ContentIdea[];
  digests: ListeningDigest[];
  role: string;
  actions: Omit<IdeaQueueActions, "onNavigateToRun">;
}) {
  const router = useRouter();
  return (
    <IdeaQueueClient
      ideas={ideas}
      digests={digests}
      role={role}
      actions={{
        ...actions,
        onNavigateToRun: (runId) => router.push(`/post/${encodeURIComponent(runId)}`),
      }}
    />
  );
}

/**
 * Trend & Social Listening Idea Queue workspace:
 * latest digest statistics banner, on-demand signal scan trigger, status filter tabs,
 * verified evidence URL pills, suggested format chips, one-click Send to Repurposing, and Dismiss controls.
 */
export function IdeaQueueClient({
  ideas,
  digests,
  role,
  actions,
}: {
  ideas: ContentIdea[];
  digests: ListeningDigest[];
  role: string;
  actions: IdeaQueueActions;
}) {
  const [activeTab, setActiveTab] = useState<FilterTab>("new");
  const [banner, setBanner] = useState<{ ok: boolean; text: string } | null>(null);
  const [busyIdeaId, setBusyIdeaId] = useState<string | null>(null);
  const [scanning, setScanning] = useState(false);
  const [isPending, startTransition] = useTransition();

  const canPromoteOrScan = canEditDrafts(role);
  const canDismiss = role !== "client_guest";
  const latestDigest = digests[0] ?? null;

  const counts = {
    new: ideas.filter((i) => i.status === "new").length,
    queued_for_run: ideas.filter((i) => i.status === "queued_for_run").length,
    dismissed: ideas.filter((i) => i.status === "dismissed" || i.status === "archived").length,
  };

  const visibleIdeas = ideas.filter((idea) => {
    if (activeTab === "dismissed") return idea.status === "dismissed" || idea.status === "archived";
    return idea.status === activeTab;
  });

  const handleScanNow = () => {
    setBanner(null);
    setScanning(true);
    startTransition(async () => {
      try {
        const res = await actions.onGenerateNow();
        if (res.ok) setBanner({ ok: true, text: res.message ?? "Signal scan completed." });
        else setBanner({ ok: false, text: res.error });
      } catch (err) {
        setBanner({ ok: false, text: err instanceof Error ? err.message : "Signal scan failed." });
      } finally {
        setScanning(false);
      }
    });
  };

  const handlePromote = (idea: ContentIdea) => {
    setBanner(null);
    setBusyIdeaId(idea.id);
    startTransition(async () => {
      try {
        const res = await actions.onPromote(idea.id);
        if (res.ok) {
          setBanner({ ok: true, text: res.message ?? "Idea sent to repurposing pipeline." });
          if (actions.onNavigateToRun) actions.onNavigateToRun(res.runId);
          else if (typeof window !== "undefined") window.location.assign(`/post/${encodeURIComponent(res.runId)}`);
        } else {
          setBanner({ ok: false, text: res.error });
        }
      } catch (err) {
        setBanner({ ok: false, text: err instanceof Error ? err.message : "Could not promote idea." });
      } finally {
        setBusyIdeaId(null);
      }
    });
  };

  const handleStatusChange = (ideaId: string, status: "new" | "dismissed" | "archived") => {
    setBanner(null);
    setBusyIdeaId(ideaId);
    startTransition(async () => {
      try {
        const res = await actions.onUpdateStatus(ideaId, status);
        if (res.ok) setBanner({ ok: true, text: res.message ?? "Updated." });
        else setBanner({ ok: false, text: res.error });
      } catch (err) {
        setBanner({ ok: false, text: err instanceof Error ? err.message : "Status update failed." });
      } finally {
        setBusyIdeaId(null);
      }
    });
  };

  const createdInLatestDigest = latestDigest
    ? Math.max(0, latestDigest.rawClusterCount - latestDigest.deduplicatedCount - latestDigest.rejectedCount)
    : 0;

  return (
    <div className="space-y-6">
      <Panel
        title="Signal scan and latest digest"
        help="Collects material competitor crawl diffs from MongoDB and anonymized 7-day inbox intent aggregates. Every idea must pass URL provenance, 30-day deduplication, and Brand Brain copy guardrails."
        actions={
          canPromoteOrScan ? (
            <button
              type="button"
              disabled={isPending || scanning}
              onClick={handleScanNow}
              className={buttonClass.primary}
            >
              {scanning ? "Scanning signals..." : "Scan Signals Now"}
            </button>
          ) : null
        }
      >
        <div className="space-y-4">
          {latestDigest ? (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-soft">
                <div className="flex flex-wrap items-center gap-1.5">
                  <Badge tone={digestTone(latestDigest.status)}>{digestStatusLabel(latestDigest.status)}</Badge>
                  <Badge tone="neutral">{digestTriggerLabel(latestDigest.triggerKind)}</Badge>
                  {latestDigest.modelUsed ? <span>Model: {latestDigest.modelUsed}</span> : null}
                </div>
                <span>
                  Ran <Time value={latestDigest.createdAt} />
                </span>
              </div>

              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <div className="border border-line bg-ground p-3">
                  <div className="text-xs font-semibold uppercase tracking-wide text-soft">Signals scanned</div>
                  <div className="mt-1 font-heading text-xl font-bold text-navy">{latestDigest.inputSignalCount}</div>
                </div>
                <div className="border border-line bg-ground p-3">
                  <div className="text-xs font-semibold uppercase tracking-wide text-soft">Ideas created</div>
                  <div className="mt-1 font-heading text-xl font-bold text-navy">{createdInLatestDigest}</div>
                </div>
                <div className="border border-line bg-ground p-3">
                  <div className="text-xs font-semibold uppercase tracking-wide text-soft">Deduplicated (30d)</div>
                  <div className="mt-1 font-heading text-xl font-bold text-navy">{latestDigest.deduplicatedCount}</div>
                </div>
                <div className="border border-line bg-ground p-3">
                  <div className="text-xs font-semibold uppercase tracking-wide text-soft">Rejected by guardrails</div>
                  <div className="mt-1 font-heading text-xl font-bold text-navy">{latestDigest.rejectedCount}</div>
                </div>
              </div>

              {latestDigest.status === "blocked_policy" ? (
                <Notice tone="warn">
                  <strong>Held by policy:</strong>{" "}
                  {latestDigest.statusReason ?? "Workspace AI consent or LLM provider setup is required before scanning."}
                </Notice>
              ) : latestDigest.status === "no_signals" ? (
                <Notice tone="info">
                  {latestDigest.statusReason ?? "No fresh competitor crawl diffs or inbox intent signals were found in the active window."}
                </Notice>
              ) : latestDigest.status === "failed" ? (
                <ErrorNote message={latestDigest.statusReason ?? "Listening digest failed."} />
              ) : null}
            </>
          ) : (
            <Notice tone="info">
              No listening digests recorded yet. Register competitor monitors on Brand Brain and click Scan Signals Now.
            </Notice>
          )}

          {!canPromoteOrScan ? (
            <p className="m-0 text-xs text-soft">
              Signed in as {roleLabel(role)}. Owners, admins, and editors can run signal scans and send ideas to repurposing.
            </p>
          ) : null}

          {banner ? (
            banner.ok ? <Notice tone="good">{banner.text}</Notice> : <ErrorNote message={banner.text} />
          ) : null}
        </div>
      </Panel>

      <div className="flex flex-wrap items-center gap-2 border-b border-line pb-3" role="tablist" aria-label="Idea status filter">
        {(
          [
            { key: "new", label: "New", count: counts.new },
            { key: "queued_for_run", label: "Sent to Repurposing", count: counts.queued_for_run },
            { key: "dismissed", label: "Dismissed", count: counts.dismissed },
          ] as const
        ).map((tab) => {
          const active = activeTab === tab.key;
          return (
            <button
              key={tab.key}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setActiveTab(tab.key)}
              className={
                active
                  ? "rounded-[4px] border border-navy bg-navy px-3.5 py-1.5 text-sm font-semibold text-white"
                  : "rounded-[4px] border border-line bg-white px-3.5 py-1.5 text-sm font-medium text-navy hover:bg-ground"
              }
            >
              {tab.label} ({tab.count})
            </button>
          );
        })}
      </div>

      {visibleIdeas.length === 0 ? (
        <Panel title="Idea cards">
          <Notice tone="info">No ideas in this tab right now.</Notice>
        </Panel>
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">
          {visibleIdeas.map((idea) => {
            const relevancePct = Math.round(idea.relevanceScore * 100);
            const isBusy = isPending && busyIdeaId === idea.id;

            return (
              <article
                key={idea.id}
                className="flex flex-col justify-between gap-4 border border-line bg-white p-5"
              >
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Badge tone={urgencyTone(idea.urgency)}>{ideaUrgencyLabel(idea.urgency)}</Badge>
                      <Badge tone="neutral">{relevancePct}% relevance</Badge>
                      <Badge tone="neutral">{counted(idea.signalCount, "signal")}</Badge>
                      {idea.status !== "new" ? (
                        <Badge tone={idea.status === "queued_for_run" ? "good" : "neutral"}>
                          {ideaStatusLabel(idea.status)}
                        </Badge>
                      ) : null}
                    </div>
                    <span className="text-xs text-soft">
                      <Time value={idea.createdAt} />
                    </span>
                  </div>

                  <h3 className="m-0 font-heading text-lg font-bold leading-snug text-navy">{idea.topic}</h3>
                  <p className="m-0 whitespace-pre-wrap text-sm leading-relaxed text-navy">{idea.recommendedAngle}</p>

                  {idea.evidenceUrls.length > 0 ? (
                    <div className="space-y-1.5">
                      <div className="text-[11px] font-semibold uppercase tracking-wide text-soft">
                        Verified evidence sources
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {idea.evidenceUrls.map((url) => (
                          <a
                            key={url}
                            href={url}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center rounded-[3px] border border-line bg-ground px-2.5 py-1 font-mono text-xs text-navy no-underline hover:border-orange hover:text-orange"
                          >
                            {formatEvidenceHost(url)}
                          </a>
                        ))}
                      </div>
                    </div>
                  ) : null}

                  {idea.suggestedFormats.length > 0 ? (
                    <div className="flex flex-wrap items-center gap-1.5 pt-1">
                      <span className="text-[11px] font-semibold uppercase tracking-wide text-soft">Formats:</span>
                      {idea.suggestedFormats.map((fmt) => (
                        <span
                          key={fmt}
                          className="inline-flex items-center rounded-[3px] border border-line bg-white px-2 py-0.5 text-xs font-medium text-navy"
                        >
                          {ideaFormatLabel(fmt)}
                        </span>
                      ))}
                    </div>
                  ) : null}
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line pt-3.5">
                  {idea.status === "queued_for_run" && idea.promotedRunId ? (
                    <Link
                      href={`/post/${encodeURIComponent(idea.promotedRunId)}`}
                      className={buttonClass.secondary}
                    >
                      Open Repurposing Run
                    </Link>
                  ) : idea.status === "new" && canPromoteOrScan ? (
                    <button
                      type="button"
                      disabled={isPending}
                      onClick={() => handlePromote(idea)}
                      className={buttonClass.primary}
                    >
                      {isBusy ? "Starting run..." : "Send to Repurposing"}
                    </button>
                  ) : (
                    <span className="text-xs text-soft">{ideaStatusLabel(idea.status)}</span>
                  )}

                  {canDismiss && idea.status === "new" ? (
                    <button
                      type="button"
                      disabled={isPending}
                      onClick={() => handleStatusChange(idea.id, "dismissed")}
                      className={buttonClass.quiet}
                    >
                      Dismiss
                    </button>
                  ) : canDismiss && (idea.status === "dismissed" || idea.status === "archived") ? (
                    <button
                      type="button"
                      disabled={isPending}
                      onClick={() => handleStatusChange(idea.id, "new")}
                      className={buttonClass.quiet}
                    >
                      Restore to New
                    </button>
                  ) : null}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
