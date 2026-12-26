"use client";

import { useState, useTransition, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { saveWorkspaceAlertsAction, sendReportNowAction } from "@/app/(app)/agency/alerts/actions";
import { useToast } from "@/components/Toaster";
import { Badge, ErrorNote, Notice, Panel, buttonClass, fieldClass, labelClass } from "@/components/ui";
import { parseEmailList, type WorkspaceAlertSettings } from "@/lib/geekapi/agency-types";

export function AlertsSettingsClient({
  workspaceName,
  initial,
}: {
  workspaceName: string;
  initial: WorkspaceAlertSettings;
}) {
  const [alertEmailsText, setAlertEmailsText] = useState(initial.alertEmails.join(", "));
  const [notifyPostFailed, setNotifyPostFailed] = useState(initial.notifyPostFailed);
  const [notifyNeedsReconnect, setNotifyNeedsReconnect] = useState(initial.notifyNeedsReconnect);
  const [notifyClientReviewAction, setNotifyClientReviewAction] = useState(initial.notifyClientReviewAction);

  const [reportEnabled, setReportEnabled] = useState(initial.reportEnabled);
  const [reportCadence, setReportCadence] = useState<"weekly" | "monthly">(
    initial.reportCadence === "monthly" ? "monthly" : "weekly",
  );
  const [reportWindowDays, setReportWindowDays] = useState<7 | 30>(initial.reportWindowDays === 30 ? 30 : 7);
  const [reportRecipientsText, setReportRecipientsText] = useState(initial.reportRecipients.join(", "));
  const [lastSentAt, setLastSentAt] = useState<string | null>(initial.reportLastSentAt);

  const [error, setError] = useState<string | null>(null);
  const [reportNotice, setReportNotice] = useState<{ tone: "good" | "warn"; text: string } | null>(null);
  const [saving, startSave] = useTransition();
  const [sending, startSend] = useTransition();

  const router = useRouter();
  const toast = useToast();

  const onSave = (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    startSave(async () => {
      const res = await saveWorkspaceAlertsAction({
        alertEmails: parseEmailList(alertEmailsText),
        notifyPostFailed,
        notifyNeedsReconnect,
        notifyClientReviewAction,
        reportEnabled,
        reportCadence,
        reportRecipients: parseEmailList(reportRecipientsText),
        reportWindowDays,
      });
      if (res.ok) {
        setLastSentAt(res.data.reportLastSentAt);
        toast.success(res.message);
        router.refresh();
      } else {
        setError(res.error);
      }
    });
  };

  const onSendNow = () => {
    setError(null);
    setReportNotice(null);
    const recipients = parseEmailList(reportRecipientsText);
    startSend(async () => {
      const res = await sendReportNowAction(recipients.length > 0 ? recipients : undefined, reportWindowDays);
      if (res.ok) {
        const tone = res.data.emailConfigured && res.data.sentCount > 0 ? "good" : "warn";
        setReportNotice({ tone, text: res.message });
        if (tone === "good") {
          setLastSentAt(new Date().toISOString());
          toast.success(res.message);
        }
        router.refresh();
      } else {
        setError(res.error);
      }
    });
  };

  return (
    <form onSubmit={onSave} className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-line bg-white px-4 py-3 text-sm">
        <span>
          Active workspace: <strong className="text-navy">{workspaceName}</strong>
        </span>
        <Badge tone="neutral">Per-workspace delivery rules</Badge>
      </div>

      {error ? <ErrorNote message={error} /> : null}
      {reportNotice ? <Notice tone={reportNotice.tone}>{reportNotice.text}</Notice> : null}

      <div className="grid items-start gap-6 lg:grid-cols-2">
        <Panel title="Operational failure & review alerts">
          <div className="space-y-4">
            <div>
              <label htmlFor="alert-emails" className={labelClass}>
                Alert recipient emails (comma or newline separated)
              </label>
              <textarea
                id="alert-emails"
                rows={3}
                className={fieldClass}
                value={alertEmailsText}
                onChange={(e) => setAlertEmailsText(e.target.value)}
                placeholder="ops@youragency.com, account-lead@youragency.com"
              />
            </div>

            <div className="space-y-3 rounded-lg border border-line bg-surface/50 p-3.5 text-sm">
              <label className="flex items-start gap-3">
                <input
                  type="checkbox"
                  checked={notifyPostFailed}
                  onChange={(e) => setNotifyPostFailed(e.target.checked)}
                  className="mt-1 h-4 w-4 rounded border-line"
                />
                <span>
                  <strong className="block text-ink">Failed post alerts</strong>
                  <span className="text-xs text-soft">
                    Email immediately whenever a scheduled post is rejected or fails to publish.
                  </span>
                </span>
              </label>

              <label className="flex items-start gap-3">
                <input
                  type="checkbox"
                  checked={notifyClientReviewAction}
                  onChange={(e) => setNotifyClientReviewAction(e.target.checked)}
                  className="mt-1 h-4 w-4 rounded border-line"
                />
                <span>
                  <strong className="block text-ink">Client review activity alerts</strong>
                  <span className="text-xs text-soft">
                    Notify your team whenever a client approves, comments, or requests changes on a review link.
                  </span>
                </span>
              </label>

              <label className="flex items-start gap-3">
                <input
                  type="checkbox"
                  checked={notifyNeedsReconnect}
                  onChange={(e) => setNotifyNeedsReconnect(e.target.checked)}
                  className="mt-1 h-4 w-4 rounded border-line"
                />
                <span>
                  <strong className="block text-ink">Social channel reconnect warnings</strong>
                  <span className="text-xs text-soft">
                    Flag expiring or revoked Meta, LinkedIn, X, or YouTube tokens before posts miss their slot.
                  </span>
                </span>
              </label>
            </div>
          </div>
        </Panel>

        <Panel title="Scheduled client performance reports">
          <div className="space-y-4">
            <label className="flex items-start gap-3 rounded-lg border border-line bg-surface/50 p-3.5 text-sm">
              <input
                type="checkbox"
                checked={reportEnabled}
                onChange={(e) => setReportEnabled(e.target.checked)}
                className="mt-1 h-4 w-4 rounded border-line"
              />
              <span>
                <strong className="block text-ink">Enable recurring performance digest</strong>
                <span className="text-xs text-soft">
                  Sends a formatted channel KPI summary (impressions, reach, engagements, clicks, engagement rate).
                </span>
              </span>
            </label>

            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="report-cadence" className={labelClass}>
                  Delivery cadence
                </label>
                <select
                  id="report-cadence"
                  className={fieldClass}
                  value={reportCadence}
                  onChange={(e) => setReportCadence(e.target.value === "monthly" ? "monthly" : "weekly")}
                >
                  <option value="weekly">Weekly digest</option>
                  <option value="monthly">Monthly executive summary</option>
                </select>
              </div>
              <div>
                <label htmlFor="report-window" className={labelClass}>
                  Metrics window
                </label>
                <select
                  id="report-window"
                  className={fieldClass}
                  value={reportWindowDays}
                  onChange={(e) => setReportWindowDays(Number(e.target.value) === 30 ? 30 : 7)}
                >
                  <option value={7}>Last 7 days</option>
                  <option value={30}>Last 30 days</option>
                </select>
              </div>
            </div>

            <div>
              <label htmlFor="report-recipients" className={labelClass}>
                Client report recipients (comma or newline separated)
              </label>
              <textarea
                id="report-recipients"
                rows={3}
                className={fieldClass}
                value={reportRecipientsText}
                onChange={(e) => setReportRecipientsText(e.target.value)}
                placeholder="marketing@clientbrand.com, founder@clientbrand.com"
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line pt-3">
              <span className="text-xs text-soft">
                {lastSentAt ? `Last sent: ${new Date(lastSentAt).toLocaleString()}` : "Not sent yet"}
              </span>
              <button type="button" disabled={sending} onClick={onSendNow} className={buttonClass.secondary}>
                {sending ? "Sending digest..." : "Send report now"}
              </button>
            </div>
          </div>
        </Panel>
      </div>

      <div className="flex justify-end">
        <button type="submit" disabled={saving} className={buttonClass.primary}>
          {saving ? "Saving settings..." : "Save alert & report settings"}
        </button>
      </div>
    </form>
  );
}
