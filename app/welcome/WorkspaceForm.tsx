"use client";

import { useActionState } from "react";
import { createWorkspace } from "@/app/welcome/actions";
import { ErrorNote, buttonClass, fieldClass, labelClass } from "@/components/ui";

export function WorkspaceForm({ suggestedName }: { suggestedName: string }) {
  const [result, submit, pending] = useActionState(createWorkspace, null);
  return (
    <form action={submit} className="space-y-4">
      <div className="space-y-1">
        <label htmlFor="name" className={labelClass}>
          Workspace name
        </label>
        <input id="name" name="name" required maxLength={200} defaultValue={suggestedName} className={fieldClass} />
      </div>
      {result && !result.ok ? <ErrorNote message={result.error} /> : null}
      <button type="submit" disabled={pending} className={buttonClass.primary}>
        {pending ? "Making your workspace…" : "Make my workspace"}
      </button>
    </form>
  );
}
