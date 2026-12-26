"use server";

import { revalidatePath } from "next/cache";
import { errorText } from "@/lib/errors";
import type {
  SendReportNowResult,
  UpsertWorkspaceAlertSettingsInput,
  WorkspaceAlertSettings,
} from "@/lib/geekapi/agency-types";
import { actionApi } from "@/lib/geekapi/server";

export type AlertsActionResult<T = WorkspaceAlertSettings> =
  | { ok: true; data: T; message: string }
  | { ok: false; error: string };

export async function saveWorkspaceAlertsAction(
  input: UpsertWorkspaceAlertSettingsInput,
): Promise<AlertsActionResult<WorkspaceAlertSettings>> {
  try {
    const saved = await actionApi.saveWorkspaceAlerts(input);
    revalidatePath("/agency/alerts");
    return { ok: true, data: saved, message: "Alert and report settings saved." };
  } catch (err) {
    return { ok: false, error: errorText(err) };
  }
}

export async function sendReportNowAction(
  recipients?: string[],
  windowDays?: number,
): Promise<AlertsActionResult<SendReportNowResult>> {
  try {
    const result = await actionApi.sendReportNow(recipients, windowDays);
    revalidatePath("/agency/alerts");
    const msg = !result.emailConfigured
      ? result.note ?? "Email sender is not configured on this server."
      : result.sentCount > 0
        ? `Sent ${result.windowDays}-day performance digest to ${result.sentCount} recipient(s).`
        : result.note ?? "No report emails were sent.";
    return { ok: true, data: result, message: msg };
  } catch (err) {
    return { ok: false, error: errorText(err) };
  }
}
