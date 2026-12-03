"use client";

import { useActionState, useState, useTransition } from "react";
import { createCta, deleteCta, updateCta } from "@/app/(app)/ctas/actions";
import { useToast } from "@/components/Toaster";
import { Badge, ErrorNote, buttonClass, fieldClass, labelClass } from "@/components/ui";
import type { Cta } from "@/lib/geekapi/runs/types";

function CtaFields({ cta, idPrefix }: { cta?: Cta; idPrefix: string }) {
  return (
    <div className="grid gap-4 md:grid-cols-2">
      <div className="space-y-1">
        <label htmlFor={`${idPrefix}-label`} className={labelClass}>
          Label
        </label>
        <input id={`${idPrefix}-label`} name="label" required maxLength={120} defaultValue={cta?.label} className={fieldClass} placeholder="Take the close-speed assessment" />
      </div>
      <div className="space-y-1">
        <label htmlFor={`${idPrefix}-targetUrl`} className={labelClass}>
          Address
        </label>
        <input
          id={`${idPrefix}-targetUrl`}
          name="targetUrl"
          type="url"
          required
          maxLength={2048}
          defaultValue={cta?.targetUrl}
          className={fieldClass}
          placeholder="https://"
        />
      </div>
      <div className="space-y-1 md:col-span-2">
        <label htmlFor={`${idPrefix}-purpose`} className={labelClass}>
          What it is for <span className="font-normal text-muted-foreground">(the article&apos;s agent reads this to choose one)</span>
        </label>
        <textarea id={`${idPrefix}-purpose`} name="purpose" rows={2} maxLength={500} defaultValue={cta?.purpose} className={fieldClass} />
      </div>
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" name="isActive" defaultChecked={cta?.isActive ?? true} />
        On: articles may close on it
      </label>
    </div>
  );
}

/** Adds a CTA. The form is cleared after a save, so the next one starts empty. */
export function NewCtaForm() {
  const [formKey, setFormKey] = useState(0);
  const toast = useToast();
  const [result, submit, pending] = useActionState(async (previous: Awaited<ReturnType<typeof createCta>> | null, form: FormData) => {
    const answer = await createCta(previous, form);
    if (answer.ok) {
      toast.success(answer.message ?? "Added.");
      setFormKey((n) => n + 1);
    }
    return answer;
  }, null);
  return (
    <form key={formKey} action={submit} className="space-y-4">
      <CtaFields idPrefix="new" />
      {result && !result.ok ? <ErrorNote message={result.error} /> : null}
      <button type="submit" disabled={pending} className={buttonClass.primary}>
        {pending ? "Adding…" : "Add CTA"}
      </button>
    </form>
  );
}

/** One CTA in the library: shown, edited in place, or deleted after a second click. */
export function CtaRow({ cta }: { cta: Cta }) {
  const [editing, setEditing] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [deleting, startDelete] = useTransition();
  const toast = useToast();
  const [result, submit, pending] = useActionState(async (previous: Awaited<ReturnType<typeof updateCta>> | null, form: FormData) => {
    const answer = await updateCta(cta.id, previous, form);
    if (answer.ok) {
      toast.success(answer.message ?? "Saved.");
      setEditing(false);
    }
    return answer;
  }, null);

  if (editing) {
    return (
      <form action={submit} className="space-y-4">
        <CtaFields cta={cta} idPrefix={cta.id} />
        {result && !result.ok ? <ErrorNote message={result.error} /> : null}
        <div className="flex gap-2">
          <button type="submit" disabled={pending} className={buttonClass.primary}>
            {pending ? "Saving…" : "Save"}
          </button>
          <button type="button" onClick={() => setEditing(false)} className={buttonClass.secondary}>
            Cancel
          </button>
        </div>
      </form>
    );
  }

  const remove = () =>
    startDelete(async () => {
      const answer = await deleteCta(cta.id);
      if (answer.ok) toast.success(`Deleted "${cta.label}".`);
      else setDeleteError(answer.error);
      setConfirming(false);
    });

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="flex flex-wrap items-center gap-2 font-semibold">
            {cta.label}
            <Badge tone={cta.isActive ? "good" : "neutral"}>{cta.isActive ? "On" : "Off"}</Badge>
          </p>
          <a href={cta.targetUrl} target="_blank" rel="noreferrer" className="break-all text-xs text-brand-ocean-blue underline">
            {cta.targetUrl}
          </a>
          {cta.purpose ? <p className="mt-1 text-sm text-muted-foreground">{cta.purpose}</p> : null}
        </div>
        <div className="flex shrink-0 gap-2">
          <button type="button" onClick={() => setEditing(true)} className={buttonClass.secondary}>
            Edit
          </button>
          {confirming ? (
            <>
              <button type="button" onClick={remove} disabled={deleting} className={buttonClass.danger}>
                {deleting ? "Deleting…" : "Delete it"}
              </button>
              <button type="button" onClick={() => setConfirming(false)} className={buttonClass.secondary}>
                Keep
              </button>
            </>
          ) : (
            <button type="button" onClick={() => setConfirming(true)} className={buttonClass.danger}>
              Delete
            </button>
          )}
        </div>
      </div>
      {deleteError ? <ErrorNote message={deleteError} /> : null}
    </div>
  );
}
