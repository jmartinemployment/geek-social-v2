"use server";

import { redirect } from "next/navigation";
import { act, actionApi, type ActionResult } from "@/lib/geekapi/server";
import type { StartRequest } from "@/lib/geekapi/runs/types";

/**
 * Starts a run from the form and opens it. Only the shape is checked here; GeekAPI checks everything else (the project is the
 * person's and its brief is finished, the page is one of its long-form pages, the workspace may use the RAG library, the video is one
 * of the workspace's uploads) and its refusal is shown. The angle is optional: left empty, the run works from the brief alone.
 */
export async function startRun(_previous: ActionResult | null, form: FormData): Promise<ActionResult> {
  const start = String(form.get("start") ?? "");
  let request: StartRequest;
  if (start === "brief" || start === "page") {
    const ragProjectId = String(form.get("ragProjectId") ?? "").trim();
    const ragAngle = String(form.get("ragAngle") ?? "").trim();
    if (!ragProjectId) return { ok: false, error: "Choose a project." };
    let ragPageId: string | null = null;
    if (start === "page") {
      ragPageId = String(form.get("ragPageId") ?? "").trim();
      if (!ragPageId) return { ok: false, error: "Choose the page the run starts from." };
    }
    request = { sourceType: "rag_project", ragProjectId, ragAngle: ragAngle || null, ragPageId };
  } else if (start === "video") {
    const sourceMediaId = String(form.get("sourceMediaId") ?? "").trim();
    const sourceTitle = String(form.get("videoTitle") ?? "").trim();
    if (!sourceMediaId) return { ok: false, error: "Choose a video." };
    request = { sourceType: "video", sourceMediaId, sourceTitle: sourceTitle || null };
  } else if (start === "text") {
    const sourceText = String(form.get("sourceText") ?? "").trim();
    const sourceTitle = String(form.get("sourceTitle") ?? "").trim();
    if (!sourceText) return { ok: false, error: "Paste the text the pieces are written from." };
    request = { sourceType: "text", sourceTitle: sourceTitle || null, sourceText };
  } else {
    return { ok: false, error: "Choose what the run starts from." };
  }

  let runId = "";
  const result = await act(async () => {
    runId = (await actionApi.startRun(request)).id;
  });
  if (!result.ok) return result;
  redirect(`/runs/${runId}`);
}
