"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { Time } from "@/components/Time";
import { Badge, ErrorNote, Notice, Panel, buttonClass, counted, fieldClass, labelClass } from "@/components/ui";
import {
  dayOfWeekLabel,
  formatSlotTime,
  normalizeQueuePlatform,
  type SmartQueueDetail,
  type SmartQueuePlatform,
  type SmartQueueSlotSpec,
} from "@/lib/geekapi/publishing/strategy-queues-types";
import type { SocialAccount } from "@/lib/geekapi/publishing/types";
import { canEditDrafts, canManageAccounts, roleLabel } from "@/lib/geekapi/team-types";
import { platformWords, postTypeWords } from "@/lib/words";

export type QueueActionResult = { ok: true; message?: string } | { ok: false; error: string };

export interface QueueDraftOption {
  id: string;
  title: string | null;
  platform: string;
  postType: string;
  reviewState: string | null;
}

export interface SmartQueuesActions {
  onCreateQueue: (payload: {
    name: string;
    category: string;
    platform: SmartQueuePlatform;
    accountId: string;
    evergreenEnabled: boolean;
    minRecycleDays: number;
    timeZone: string;
  }) => Promise<QueueActionResult>;
  onUpdateQueue: (
    queueId: string,
    payload: {
      name: string;
      category: string;
      evergreenEnabled: boolean;
      minRecycleDays: number;
      timeZone: string;
    },
  ) => Promise<QueueActionResult>;
  onSetPaused: (queueId: string, isPaused: boolean) => Promise<QueueActionResult>;
  onDeleteQueue: (queueId: string) => Promise<QueueActionResult>;
  onReplaceSlots: (queueId: string, slots: SmartQueueSlotSpec[]) => Promise<QueueActionResult>;
  onEnqueueItem: (queueId: string, draftId: string) => Promise<QueueActionResult>;
  onRemoveItem: (queueId: string, itemId: string) => Promise<QueueActionResult>;
  onAdvanceQueue: (queueId: string) => Promise<QueueActionResult>;
}

const TIME_ZONES = [
  "America/New_York",
  "America/Chicago",
  "America/Denver",
  "America/Los_Angeles",
  "UTC",
] as const;

const MINUTES: (0 | 15 | 30 | 45)[] = [0, 15, 30, 45];

/**
 * Smart Queues & Evergreen Recycling management workspace.
 * Enforces human-approval visibility: evergreen recycled drafts always enter Planner as Waiting for Approval.
 */
export function SmartQueuesClient({
  queues,
  accounts,
  drafts,
  role,
  actions,
}: {
  queues: SmartQueueDetail[];
  accounts: SocialAccount[];
  drafts: QueueDraftOption[];
  role: string;
  actions: SmartQueuesActions;
}) {
  const [banner, setBanner] = useState<{ ok: boolean; text: string } | null>(null);
  const [isPending, startTransition] = useTransition();

  // Create form state
  const eligibleAccounts = accounts
    .map((a) => ({ account: a, platform: normalizeQueuePlatform(a.platform) }))
    .filter((x): x is { account: SocialAccount; platform: SmartQueuePlatform } => x.platform !== null);

  const [newName, setNewName] = useState("");
  const [newCategory, setNewCategory] = useState("authority");
  const [newAccountId, setNewAccountId] = useState(eligibleAccounts[0]?.account.id ?? "");
  const [newEvergreen, setNewEvergreen] = useState(false);
  const [newRecycleDays, setNewRecycleDays] = useState(30);
  const [newTimeZone, setNewTimeZone] = useState<string>("America/New_York");

  // Per-queue inline draft/slot pickers
  const [slotDayByQueue, setSlotDayByQueue] = useState<Record<string, number>>({});
  const [slotHourByQueue, setSlotHourByQueue] = useState<Record<string, number>>({});
  const [slotMinuteByQueue, setSlotMinuteByQueue] = useState<Record<string, 0 | 15 | 30 | 45>>({});
  const [draftPickByQueue, setDraftPickByQueue] = useState<Record<string, string>>({});

  const canEdit = canEditDrafts(role);
  const canDelete = canManageAccounts(role);
  const canSchedule = role !== "client_guest";

  const runAction = (fn: () => Promise<QueueActionResult>, onSuccess?: () => void) => {
    setBanner(null);
    startTransition(async () => {
      try {
        const res = await fn();
        if (res.ok) {
          setBanner({ ok: true, text: res.message ?? "Saved." });
          onSuccess?.();
        } else {
          setBanner({ ok: false, text: res.error });
        }
      } catch (err) {
        setBanner({ ok: false, text: err instanceof Error ? err.message : "Action failed." });
      }
    });
  };

  const handleCreate = () => {
    const picked = eligibleAccounts.find((x) => x.account.id === newAccountId);
    if (!picked) {
      setBanner({ ok: false, text: "Connect a LinkedIn, Facebook, Instagram, or YouTube account first." });
      return;
    }
    if (!newName.trim()) {
      setBanner({ ok: false, text: "Enter a name for the Smart Queue." });
      return;
    }
    runAction(
      () =>
        actions.onCreateQueue({
          name: newName.trim(),
          category: newCategory.trim() || "general",
          platform: picked.platform,
          accountId: picked.account.id,
          evergreenEnabled: newEvergreen,
          minRecycleDays: newRecycleDays,
          timeZone: newTimeZone,
        }),
      () => setNewName(""),
    );
  };

  return (
    <div className="space-y-6">
      <Notice tone="info">
        Smart Queues schedule only approved drafts into open weekly slots. When Evergreen recycling is enabled,
        eligible posts are cloned into Calendar as Waiting for Approval so a human approves every recycled post before
        it can publish.
      </Notice>

      {banner ? (
        banner.ok ? (
          <Notice tone="good">{banner.text}</Notice>
        ) : (
          <ErrorNote message={banner.text} />
        )
      ) : null}

      {canEdit ? (
        <Panel
          title="Create Smart Queue"
          help="Pair a connected social account with a category, weekly time zone, and optional Evergreen recycling window."
        >
          {eligibleAccounts.length === 0 ? (
            <Notice tone="warn">
              Connect a LinkedIn, Facebook, Instagram, or YouTube account on the{" "}
              <Link href="/accounts" className="font-semibold text-navy underline">
                Accounts
              </Link>{" "}
              page before creating a Smart Queue.
            </Notice>
          ) : (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              <div>
                <label className={labelClass} htmlFor="queue-name">
                  Queue name
                </label>
                <input
                  id="queue-name"
                  type="text"
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder="LinkedIn Weekly Authority"
                  maxLength={120}
                  className={fieldClass}
                />
              </div>

              <div>
                <label className={labelClass} htmlFor="queue-account">
                  Connected account
                </label>
                <select
                  id="queue-account"
                  value={newAccountId}
                  onChange={(e) => setNewAccountId(e.target.value)}
                  className={fieldClass}
                >
                  {eligibleAccounts.map(({ account, platform }) => (
                    <option key={account.id} value={account.id}>
                      {account.displayName} ({platformWords(platform)})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className={labelClass} htmlFor="queue-category">
                  Category
                </label>
                <input
                  id="queue-category"
                  type="text"
                  value={newCategory}
                  onChange={(e) => setNewCategory(e.target.value)}
                  maxLength={64}
                  className={fieldClass}
                />
              </div>

              <div>
                <label className={labelClass} htmlFor="queue-tz">
                  Time zone
                </label>
                <select
                  id="queue-tz"
                  value={newTimeZone}
                  onChange={(e) => setNewTimeZone(e.target.value)}
                  className={fieldClass}
                >
                  {TIME_ZONES.map((tz) => (
                    <option key={tz} value={tz}>
                      {tz}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className={labelClass} htmlFor="queue-recycle-days">
                  Min recycle interval (days)
                </label>
                <input
                  id="queue-recycle-days"
                  type="number"
                  min={7}
                  max={365}
                  value={newRecycleDays}
                  onChange={(e) => setNewRecycleDays(Math.max(7, Math.min(365, Number(e.target.value) || 30)))}
                  className={fieldClass}
                />
              </div>

              <div className="flex flex-col justify-end gap-2">
                <label className="flex items-center gap-2 text-sm text-navy">
                  <input
                    type="checkbox"
                    checked={newEvergreen}
                    onChange={(e) => setNewEvergreen(e.target.checked)}
                  />
                  <span>Enable Evergreen recycling (enters Calendar as Waiting for Approval)</span>
                </label>
                <button
                  type="button"
                  disabled={isPending}
                  onClick={handleCreate}
                  className={buttonClass.primary}
                >
                  Create Smart Queue
                </button>
              </div>
            </div>
          )}
        </Panel>
      ) : (
        <Notice tone="info">
          Signed in as {roleLabel(role)}. Queue creation requires owner, admin, or editor access.
        </Notice>
      )}

      {queues.length === 0 ? (
        <Panel title="Configured Smart Queues">
          <Notice tone="info">No Smart Queues configured yet.</Notice>
        </Panel>
      ) : (
        <div className="space-y-5">
          {queues.map((detail) => {
            const { queue, slots, items } = detail;
            const account = accounts.find((a) => a.id === queue.accountId);
            const matchingDrafts = drafts.filter((d) => normalizeQueuePlatform(d.platform) === queue.platform);
            const selectedDay = slotDayByQueue[queue.id] ?? 2; // Tuesday default
            const selectedHour = slotHourByQueue[queue.id] ?? 10;
            const selectedMinute = slotMinuteByQueue[queue.id] ?? 0;
            const selectedDraftId = draftPickByQueue[queue.id] ?? matchingDrafts[0]?.id ?? "";

            const handleAddSlot = () => {
              const nextSlots: SmartQueueSlotSpec[] = [
                ...slots.map((s) => ({
                  dayOfWeek: s.dayOfWeek,
                  localHour: s.localHour,
                  localMinute: s.localMinute,
                  isActive: s.isActive,
                })),
                { dayOfWeek: selectedDay, localHour: selectedHour, localMinute: selectedMinute, isActive: true },
              ];
              runAction(() => actions.onReplaceSlots(queue.id, nextSlots));
            };

            const handleRemoveSlot = (slotId: string) => {
              const nextSlots: SmartQueueSlotSpec[] = slots
                .filter((s) => s.id !== slotId)
                .map((s) => ({
                  dayOfWeek: s.dayOfWeek,
                  localHour: s.localHour,
                  localMinute: s.localMinute,
                  isActive: s.isActive,
                }));
              runAction(() => actions.onReplaceSlots(queue.id, nextSlots));
            };

            return (
              <Panel
                key={queue.id}
                title={queue.name}
                actions={
                  <div className="flex flex-wrap items-center gap-2">
                    {canSchedule ? (
                      <>
                        <button
                          type="button"
                          disabled={isPending || queue.isPaused}
                          onClick={() => runAction(() => actions.onAdvanceQueue(queue.id))}
                          className={buttonClass.primary}
                        >
                          Schedule Next Slot
                        </button>
                        <button
                          type="button"
                          disabled={isPending}
                          onClick={() => runAction(() => actions.onSetPaused(queue.id, !queue.isPaused))}
                          className={buttonClass.secondary}
                        >
                          {queue.isPaused ? "Resume Queue" : "Pause Queue"}
                        </button>
                      </>
                    ) : null}
                    {canDelete ? (
                      <button
                        type="button"
                        disabled={isPending}
                        onClick={() => runAction(() => actions.onDeleteQueue(queue.id))}
                        className={buttonClass.quiet}
                      >
                        Delete
                      </button>
                    ) : null}
                  </div>
                }
              >
                <div className="space-y-5">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge tone={queue.isPaused ? "warn" : "good"}>{queue.isPaused ? "Paused" : "Active"}</Badge>
                    <Badge tone="neutral">{platformWords(queue.platform)}</Badge>
                    <Badge tone="neutral">{account ? account.displayName : "Account"}</Badge>
                    <Badge tone="neutral">Category: {queue.category}</Badge>
                    <Badge tone="neutral">{queue.timeZone}</Badge>
                    <Badge tone={queue.evergreenEnabled ? "good" : "neutral"}>
                      {queue.evergreenEnabled
                        ? `Evergreen ON (recycles after ${queue.minRecycleDays}d to Waiting)`
                        : "Evergreen OFF"}
                    </Badge>
                    {canEdit ? (
                      <button
                        type="button"
                        disabled={isPending}
                        onClick={() =>
                          runAction(() =>
                            actions.onUpdateQueue(queue.id, {
                              name: queue.name,
                              category: queue.category,
                              evergreenEnabled: !queue.evergreenEnabled,
                              minRecycleDays: queue.minRecycleDays,
                              timeZone: queue.timeZone,
                            }),
                          )
                        }
                        className="ml-auto text-xs font-semibold text-navy underline hover:text-orange"
                      >
                        {queue.evergreenEnabled ? "Turn Evergreen Off" : "Turn Evergreen On"}
                      </button>
                    ) : null}
                  </div>

                  {/* Weekly Slots */}
                  <div className="space-y-2 border-t border-line pt-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h3 className="m-0 font-heading text-sm font-bold text-navy">
                        Weekly time slots ({counted(slots.length, "slot")})
                      </h3>
                    </div>

                    {slots.length === 0 ? (
                      <p className="m-0 text-sm text-soft">
                        No weekly slots configured yet. Add slots below or apply Best Times from Analytics.
                      </p>
                    ) : (
                      <div className="flex flex-wrap gap-2">
                        {slots.map((slot) => (
                          <span
                            key={slot.id}
                            className="inline-flex items-center gap-1.5 rounded-[3px] border border-line bg-ground px-2.5 py-1 text-xs font-medium text-navy"
                          >
                            <span>
                              {dayOfWeekLabel(slot.dayOfWeek, true)} {formatSlotTime(slot.localHour, slot.localMinute)}
                            </span>
                            {canEdit ? (
                              <button
                                type="button"
                                disabled={isPending}
                                aria-label={`Remove ${dayOfWeekLabel(slot.dayOfWeek)} ${formatSlotTime(slot.localHour, slot.localMinute)}`}
                                onClick={() => handleRemoveSlot(slot.id)}
                                className="text-soft hover:text-danger"
                              >
                                x
                              </button>
                            ) : null}
                          </span>
                        ))}
                      </div>
                    )}

                    {canEdit ? (
                      <div className="flex flex-wrap items-end gap-2 pt-2">
                        <div>
                          <label className="block text-[11px] font-semibold text-soft" htmlFor={`day-${queue.id}`}>
                            Day
                          </label>
                          <select
                            id={`day-${queue.id}`}
                            value={selectedDay}
                            onChange={(e) => setSlotDayByQueue((p) => ({ ...p, [queue.id]: Number(e.target.value) }))}
                            className={fieldClass}
                          >
                            {[0, 1, 2, 3, 4, 5, 6].map((d) => (
                              <option key={d} value={d}>
                                {dayOfWeekLabel(d)}
                              </option>
                            ))}
                          </select>
                        </div>
                        <div>
                          <label className="block text-[11px] font-semibold text-soft" htmlFor={`hour-${queue.id}`}>
                            Hour
                          </label>
                          <select
                            id={`hour-${queue.id}`}
                            value={selectedHour}
                            onChange={(e) => setSlotHourByQueue((p) => ({ ...p, [queue.id]: Number(e.target.value) }))}
                            className={fieldClass}
                          >
                            {Array.from({ length: 24 }, (_, h) => (
                              <option key={h} value={h}>
                                {formatSlotTime(h, 0)}
                              </option>
                            ))}
                          </select>
                        </div>
                        <div>
                          <label className="block text-[11px] font-semibold text-soft" htmlFor={`min-${queue.id}`}>
                            Min
                          </label>
                          <select
                            id={`min-${queue.id}`}
                            value={selectedMinute}
                            onChange={(e) =>
                              setSlotMinuteByQueue((p) => ({
                                ...p,
                                [queue.id]: Number(e.target.value) as 0 | 15 | 30 | 45,
                              }))
                            }
                            className={fieldClass}
                          >
                            {MINUTES.map((m) => (
                              <option key={m} value={m}>
                                :{String(m).padStart(2, "0")}
                              </option>
                            ))}
                          </select>
                        </div>
                        <button
                          type="button"
                          disabled={isPending}
                          onClick={handleAddSlot}
                          className={buttonClass.secondary}
                        >
                          Add Slot
                        </button>
                      </div>
                    ) : null}
                  </div>

                  {/* Queued Items */}
                  <div className="space-y-2 border-t border-line pt-4">
                    <h3 className="m-0 font-heading text-sm font-bold text-navy">
                      Queued drafts ({counted(items.length, "item")})
                    </h3>

                    {items.length === 0 ? (
                      <p className="m-0 text-sm text-soft">No drafts in this queue yet.</p>
                    ) : (
                      <ul className="m-0 divide-y divide-line border border-line p-0">
                        {items.map((item) => (
                          <li key={item.id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2.5">
                            <div className="space-y-0.5">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span className="text-sm font-semibold text-navy">
                                  {item.draftTitle || `Draft ${item.draftId.slice(0, 8)}`}
                                </span>
                                {item.draftPostType ? (
                                  <Badge tone="neutral">{postTypeWords(item.draftPostType)}</Badge>
                                ) : null}
                                <Badge tone={item.draftReviewState === "approved" ? "good" : "warn"}>
                                  {item.draftReviewState === "approved" ? "Approved" : item.draftReviewState ?? "Waiting"}
                                </Badge>
                                <Badge tone={item.status === "scheduled" ? "good" : "neutral"}>{item.status}</Badge>
                                {item.recycleCount > 0 ? (
                                  <Badge tone="neutral">Recycled {item.recycleCount}x</Badge>
                                ) : null}
                              </div>
                              {item.lastScheduledAt ? (
                                <div className="text-xs text-soft">
                                  Last scheduled: <Time value={item.lastScheduledAt} />
                                </div>
                              ) : null}
                            </div>

                            {canEdit ? (
                              <button
                                type="button"
                                disabled={isPending}
                                onClick={() => runAction(() => actions.onRemoveItem(queue.id, item.id))}
                                className={buttonClass.quiet}
                              >
                                Remove
                              </button>
                            ) : null}
                          </li>
                        ))}
                      </ul>
                    )}

                    {canEdit && matchingDrafts.length > 0 ? (
                      <div className="flex flex-wrap items-end gap-2 pt-2">
                        <div className="min-w-[240px] flex-1">
                          <label className="block text-[11px] font-semibold text-soft" htmlFor={`draft-${queue.id}`}>
                            Add workspace draft
                          </label>
                          <select
                            id={`draft-${queue.id}`}
                            value={selectedDraftId}
                            onChange={(e) => setDraftPickByQueue((p) => ({ ...p, [queue.id]: e.target.value }))}
                            className={fieldClass}
                          >
                            {matchingDrafts.map((d) => (
                              <option key={d.id} value={d.id}>
                                {(d.title || `Draft ${d.id.slice(0, 8)}`) +
                                  ` (${postTypeWords(d.postType)}, ${d.reviewState ?? "waiting"})`}
                              </option>
                            ))}
                          </select>
                        </div>
                        <button
                          type="button"
                          disabled={isPending || !selectedDraftId}
                          onClick={() => runAction(() => actions.onEnqueueItem(queue.id, selectedDraftId))}
                          className={buttonClass.secondary}
                        >
                          Add to Queue
                        </button>
                      </div>
                    ) : null}
                  </div>
                </div>
              </Panel>
            );
          })}
        </div>
      )}
    </div>
  );
}
