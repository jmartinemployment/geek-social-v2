"use client";

import { useActionState, useState, useTransition } from "react";
import { createCta, deleteCta, updateCta } from "@/app/(app)/ctas/actions";
import { useToast } from "@/components/Toaster";
import { Badge, ErrorNote, buttonClass, fieldClass, labelClass, tableClass } from "@/components/ui";
import type { Cta } from "@/lib/geekapi/runs/types";

function CtaFields({ cta, idPrefix }: { cta?: Cta; idPrefix: string }) {
  return (
    <div className="grid gap-3.5">
      <div className="space-y-1">
        <label htmlFor={`${idPrefix}-label`} className={labelClass}>
          Words on the link
        </label>
        <input id={`${idPrefix}-label`} name="label" required maxLength={120} defaultValue={cta?.label} className={fieldClass} placeholder="Book a call" />
      </div>
      <div className="space-y-1">
        <label htmlFor={`${idPrefix}-purpose`} className={labelClass}>
          When to use it
        </label>
        <textarea
          id={`${idPrefix}-purpose`}
          name="purpose"
          rows={3}
          maxLength={500}
          defaultValue={cta?.purpose}
          className={fieldClass}
          placeholder="Who it is for, so a run knows when it fits"
        />
      </div>
      <div className="space-y-1">
        <label htmlFor={`${idPrefix}-targetUrl`} className={labelClass}>
          Goes to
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
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" name="isActive" defaultChecked={cta?.isActive ?? true} className="size-4 accent-orange" />
        On: a run may close an article on it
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
        {pending ? "Adding…" : "Add the CTA"}
      </button>
    </form>
  );
}

/** One CTA in the library, as a row of its table: shown, edited in place, or deleted after a second click. */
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
      <tr>
        <td colSpan={4} className={tableClass.cell}>
          <form action={submit} className="max-w-xl space-y-4">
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
        </td>
      </tr>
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
    <tr className="last:[&>td]:border-b-0">
      <td className={tableClass.cell}>
        <span className="block font-bold">{cta.label}</span>
        <Badge tone={cta.isActive ? "good" : "neutral"}>{cta.isActive ? "On" : "Paused"}</Badge>
      </td>
      <td className={tableClass.cell}>{cta.purpose ? cta.purpose : <span className="text-soft">Not said</span>}</td>
      <td className={tableClass.cell}>
        <a href={cta.targetUrl} target="_blank" rel="noreferrer" className="break-all text-brand-ocean-blue underline">
          {cta.targetUrl.replace(/^https?:\/\//, "")}
        </a>
      </td>
      <td className={`${tableClass.cell} text-right`}>
        <div className="flex flex-wrap justify-end gap-2">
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
        {deleteError ? (
          <div className="mt-2 text-left">
            <ErrorNote message={deleteError} />
          </div>
        ) : null}
      </td>
    </tr>
  );
}
