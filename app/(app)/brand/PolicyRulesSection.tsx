"use client";

import { useActionState, useState, useTransition } from "react";
import { addBrandRule, removeBrandRule } from "@/app/(app)/brand/actions";
import { useToast } from "@/components/Toaster";
import { Badge, ErrorNote, Notice, Panel, buttonClass, fieldClass, labelClass, tableClass } from "@/components/ui";
import {
  BRAND_PLATFORMS,
  BRAND_RULE_SEVERITIES,
  BRAND_RULE_TYPES,
  brandRuleTypeLabel,
  type BrandPolicyRule,
} from "@/lib/geekapi/brand-types";
import { canManageBrandBrain, roleLabel } from "@/lib/geekapi/team-types";
import { platformWords } from "@/lib/words";

function RuleRow({ rule, editable }: { rule: BrandPolicyRule; editable: boolean }) {
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [deleting, startDelete] = useTransition();
  const toast = useToast();

  const onRemove = () =>
    startDelete(async () => {
      setError(null);
      const answer = await removeBrandRule(rule.id);
      if (answer.ok) toast.success(answer.message ?? "Removed.");
      else setError(answer.error);
      setConfirming(false);
    });

  return (
    <tr className="last:[&>td]:border-b-0">
      <td className={tableClass.cell}>
        <span className="block font-semibold text-navy">{brandRuleTypeLabel(rule.ruleType)}</span>
        <span className="text-xs text-soft">{rule.platformScope ? platformWords(rule.platformScope) : "All platforms"}</span>
      </td>
      <td className={tableClass.cell}>
        <code className="break-all rounded bg-ground px-1.5 py-0.5 font-mono text-xs text-navy">{rule.pattern}</code>
        {rule.replacementOrHint ? <p className="mt-1 text-xs text-soft">{rule.replacementOrHint}</p> : null}
      </td>
      <td className={tableClass.cell}>
        <Badge tone={rule.severity === "blocker" ? "bad" : "warn"}>{rule.severity === "blocker" ? "Blocker" : "Warning"}</Badge>
      </td>
      <td className={`${tableClass.cell} text-right`}>
        {editable ? (
          <div className="flex flex-wrap justify-end gap-2">
            {confirming ? (
              <>
                <button type="button" onClick={onRemove} disabled={deleting} className={buttonClass.danger}>
                  {deleting ? "Deleting…" : "Confirm delete"}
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
        ) : (
          <span className="text-xs text-soft">Read only</span>
        )}
        {error ? (
          <div className="mt-2 text-left">
            <ErrorNote message={error} />
          </div>
        ) : null}
      </td>
    </tr>
  );
}

export function PolicyRulesSection({
  profileId,
  rules,
  role,
}: {
  profileId: string | null;
  rules: BrandPolicyRule[];
  role: string;
}) {
  const editable = canManageBrandBrain(role);
  const [formKey, setFormKey] = useState(0);
  const toast = useToast();
  const [result, submit, pending] = useActionState(async (prev: Awaited<ReturnType<typeof addBrandRule>> | null, form: FormData) => {
    const answer = await addBrandRule(prev, form);
    if (answer.ok) {
      toast.success(answer.message ?? "Rule added.");
      setFormKey((n) => n + 1);
    }
    return answer;
  }, null);

  return (
    <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_380px]">
      <Panel title={`Copy policy rules (${rules.length})`} flush>
        {rules.length === 0 ? (
          <div className="p-5">
            <Notice tone="info">No workspace policy rules yet. Universal dash, PII and character limits still apply.</Notice>
          </div>
        ) : (
          <table className={`${tableClass.table} min-w-[38rem]`}>
            <thead>
              <tr>
                <th className={tableClass.head}>Rule</th>
                <th className={tableClass.head}>Pattern and guidance</th>
                <th className={tableClass.head}>Severity</th>
                <th className={tableClass.head}>
                  <span className="sr-only">Actions</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {rules.map((rule) => (
                <RuleRow key={rule.id} rule={rule} editable={editable} />
              ))}
            </tbody>
          </table>
        )}
      </Panel>

      <Panel
        title="Add a policy rule"
        help="Blocker rules stop a draft from being submitted for review or approved until fixed."
      >
        {!profileId ? (
          <Notice tone="warn">Save your brand profile first to attach policy rules.</Notice>
        ) : !editable ? (
          <Notice tone="info">Signed in as {roleLabel(role)}. Only owners and admins can add or remove policy rules.</Notice>
        ) : (
          <form key={formKey} action={submit} className="space-y-3.5">
            <input type="hidden" name="brandProfileId" value={profileId} />
            <div className="space-y-1">
              <label htmlFor="rule-type" className={labelClass}>
                Rule type
              </label>
              <select id="rule-type" name="ruleType" defaultValue="banned_phrase" className={fieldClass}>
                {BRAND_RULE_TYPES.map((type) => (
                  <option key={type} value={type}>
                    {brandRuleTypeLabel(type)}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1">
              <label htmlFor="rule-pattern" className={labelClass}>
                Pattern or phrase
              </label>
              <input
                id="rule-pattern"
                name="pattern"
                required
                maxLength={500}
                placeholder="e.g. \\bSMBs?\\b or example.com"
                className={`${fieldClass} font-mono text-sm`}
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <label htmlFor="rule-platform" className={labelClass}>
                  Platform
                </label>
                <select id="rule-platform" name="platformScope" defaultValue="" className={fieldClass}>
                  <option value="">All platforms</option>
                  {BRAND_PLATFORMS.map((p) => (
                    <option key={p} value={p}>
                      {platformWords(p)}
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1">
                <label htmlFor="rule-severity" className={labelClass}>
                  Severity
                </label>
                <select id="rule-severity" name="severity" defaultValue="blocker" className={fieldClass}>
                  {BRAND_RULE_SEVERITIES.map((s) => (
                    <option key={s} value={s}>
                      {s === "blocker" ? "Blocker" : "Warning"}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div className="space-y-1">
              <label htmlFor="rule-hint" className={labelClass}>
                Replacement or guidance
              </label>
              <input
                id="rule-hint"
                name="replacementOrHint"
                maxLength={500}
                placeholder="Say small businesses instead."
                className={fieldClass}
              />
            </div>
            {result && !result.ok ? <ErrorNote message={result.error} /> : null}
            <button type="submit" disabled={pending} className={buttonClass.primary}>
              {pending ? "Adding…" : "Add rule"}
            </button>
          </form>
        )}
      </Panel>
    </div>
  );
}
