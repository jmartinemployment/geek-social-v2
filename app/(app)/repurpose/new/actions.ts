"use server";

import { redirect } from "next/navigation";
import { act, actionApi, type ActionResult } from "@/lib/repurposing/server";
import type { StartRequest } from "@/lib/repurposing/types";

/**
 * Starts a run from the form and opens it. Only the shape is checked here; GeekAPI checks everything else (the project is
 * the person's, the page is one of its long-form pages, the workspace may use the RAG library, the video is one of the
 * workspace's uploads) and its refusal is shown.
 */
export async function startRun(_previous: ActionResult | null, form: FormData): Promise<ActionResult> {
  const source = String(form.get("source") ?? "");
  let request: StartRequest;
  if (source === "rag_project") {
    const ragProjectId = String(form.get("ragProjectId") ?? "").trim();
    const ragAngle = String(form.get("ragAngle") ?? "").trim();
    const startFrom = String(form.get("startFrom") ?? "new");
    if (!ragProjectId) return { ok: false, error: "Choose a project." };
    if (!ragAngle) return { ok: false, error: "Say what angle the pieces should take." };
    request = { sourceType: "rag_project", ragProjectId, ragAngle, ragPageId: startFrom === "new" ? null : startFrom };
  } else if (source === "video") {
    const sourceMediaId = String(form.get("sourceMediaId") ?? "").trim();
    const sourceTitle = String(form.get("videoTitle") ?? "").trim();
    if (!sourceMediaId) return { ok: false, error: "Choose a video." };
    request = { sourceType: "video", sourceMediaId, sourceTitle: sourceTitle || null };
  } else if (source === "text") {
    const sourceText = String(form.get("sourceText") ?? "").trim();
    const sourceTitle = String(form.get("sourceTitle") ?? "").trim();
    if (!sourceText) return { ok: false, error: "Paste the text the pieces are written from." };
    request = { sourceType: "text", sourceTitle: sourceTitle || null, sourceText };
  } else {
    return { ok: false, error: "Choose what the run starts from." };
  }

  let workflowId = "";
  const result = await act(async () => {
    workflowId = (await actionApi.startWorkflow(request)).id;
  });
  if (!result.ok) return result;
  redirect(`/repurpose/${workflowId}`);
}
