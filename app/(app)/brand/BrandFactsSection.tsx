"use client";

import { useActionState, useState, useTransition } from "react";
import { addBrandFact, setBrandFactStatus } from "@/app/(app)/brand/actions";
import { useToast } from "@/components/Toaster";
import { Badge, ErrorNote, Notice, Panel, buttonClass, counted, fieldClass, labelClass, tableClass } from "@/components/ui";
import { BRAND_FACT_CATEGORIES, brandFactCategoryLabel, type BrandFact } from "@/lib/geekapi/brand-types";
import { canApproveBrandFacts, canProposeBrandFacts, roleLabel } from "@/lib/geekapi/team-types";

function FactRow({ fact, canApprove }: { fact: BrandFact; canApprove: boolean }) {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const toast = useToast();

  const updateStatus = (status: "approved" | "deprecated" | "draft") =>
    startTransition(async () => {
      setError(null);
      const answer = await setBrandFactStatus(fact.id, status);
      if (answer.ok) toast.success(answer.message ?? "Updated.");
      else setError(answer.error);
    });

  const tone = fact.status === "approved" ? "good" : fact.status === "deprecated" ? "neutral" : "warn";

  return (
    <tr className="last:[&>td]:border-b-0">
      <td className={tableClass.cell}>
        <span className="block font-semibold text-navy">{brandFactCategoryLabel(fact.category)}</span>
        <Badge tone={tone}>{fact.status === "approved" ? "Approved" : fact.status === "deprecated" ? "Deprecated" : "Draft"}</Badge>
      </td>
      <td className={tableClass.cell}>
        <p className="whitespace-pre-wrap break-words text-navy">{fact.claimText}</p>
        {fact.sourceUrl ? (
          <a href={fact.sourceUrl} target="_blank" rel="noreferrer" className="mt-1 inline-block break-all text-xs text-brand-ocean-blue underline">
            {fact.sourceUrl}
          </a>
        ) : null}
        {error ? (
          <div className="mt-2">
            <ErrorNote message={error} />
          </div>
        ) : null}
      </td>
      <td className={`${tableClass.cell} text-right`}>
        {canApprove ? (
          <div className="flex flex-wrap justify-end gap-2">
            {fact.status !== "approved" ? (
              <button type="button" disabled={pending} onClick={() => updateStatus("approved")} className={buttonClass.secondary}>
                Approve
              </button>
            ) : null}
            {fact.status !== "deprecated" ? (
              <button type="button" disabled={pending} onClick={() => updateStatus("deprecated")} className={buttonClass.danger}>
                Deprecate
              </button>
            ) : null}
          </div>
        ) : (
          <span className="text-xs text-soft">Reviewer approval required</span>
        )}
      </td>
    </tr>
  );
}

export function BrandFactsSection({
  profileId,
  facts,
  role,
}: {
  profileId: string | null;
  facts: BrandFact[];
  role: string;
}) {
  const canPropose = canProposeBrandFacts(role);
  const canApprove = canApproveBrandFacts(role);
  const [filter, setFilter] = useState<"all" | "draft" | "approved" | "deprecated">("all");
  const [formKey, setFormKey] = useState(0);
  const toast = useToast();

  const [result, submit, pending] = useActionState(async (prev: Awaited<ReturnType<typeof addBrandFact>> | null, form: FormData) => {
    const answer = await addBrandFact(prev, form);
    if (answer.ok) {
      toast.success(answer.message ?? "Fact added.");
      setFormKey((n) => n + 1);
    }
    return answer;
  }, null);

  const visible = filter === "all" ? facts : facts.filter((f) => f.status === filter);

  return (
    <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_380px]">
      <Panel
        title={`Verified facts (${counted(visible.length, "fact")})`}
        flush
        actions={
          <div className="flex flex-wrap gap-1.5" role="group" aria-label="Filter facts by status">
            {(["all", "draft", "approved", "deprecated"] as const).map((tab) => (
              <button
                key={tab}
                type="button"
                onClick={() => setFilter(tab)}
                aria-pressed={filter === tab}
                className={
                  filter === tab
                    ? "rounded-lg border border-navy bg-navy px-2.5 py-1 text-xs font-semibold text-white"
                    : "rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100 hover:text-navy"
                }
              >
                {tab === "all" ? "All" : tab[0].toUpperCase() + tab.slice(1)}
              </button>
            ))}
          </div>
        }
      >
        {visible.length === 0 ? (
          <div className="p-5">
            <Notice tone="info">No facts match this filter.</Notice>
          </div>
        ) : (
          <table className={`${tableClass.table} min-w-[38rem]`}>
            <thead>
              <tr>
                <th className={tableClass.head}>Category and status</th>
                <th className={tableClass.head}>Claim</th>
                <th className={tableClass.head}>
                  <span className="sr-only">Actions</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {visible.map((fact) => (
                <FactRow key={fact.id} fact={fact} canApprove={canApprove} />
              ))}
            </tbody>
          </table>
        )}
      </Panel>

      <Panel
        title="Propose a fact"
        help="New facts start as draft and must be approved by a reviewer, admin or owner before writers rely on them."
      >
        {!profileId ? (
          <Notice tone="warn">Save your brand profile first to add brand facts.</Notice>
        ) : !canPropose ? (
          <Notice tone="info">Signed in as {roleLabel(role)}. Editors, admins and owners can propose new facts.</Notice>
        ) : (
          <form key={formKey} action={submit} className="space-y-3.5">
            <input type="hidden" name="brandProfileId" value={profileId} />
            <div className="space-y-1">
              <label htmlFor="fact-category" className={labelClass}>
                Category
              </label>
              <select id="fact-category" name="category" defaultValue="product_spec" className={fieldClass}>
                {BRAND_FACT_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {brandFactCategoryLabel(c)}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1">
              <label htmlFor="fact-claim" className={labelClass}>
                Claim text
              </label>
              <textarea
                id="fact-claim"
                name="claimText"
                rows={4}
                required
                maxLength={2000}
                placeholder="State one concrete, verifiable fact in plain English."
                className={fieldClass}
              />
            </div>
            <div className="space-y-1">
              <label htmlFor="fact-source" className={labelClass}>
                Source URL (optional)
              </label>
              <input
                id="fact-source"
                name="sourceUrl"
                type="url"
                maxLength={2048}
                placeholder="https://"
                className={fieldClass}
              />
            </div>
            {result && !result.ok ? <ErrorNote message={result.error} /> : null}
            <button type="submit" disabled={pending} className={buttonClass.primary}>
              {pending ? "Adding…" : "Add draft fact"}
            </button>
          </form>
        )}
      </Panel>
    </div>
  );
}
