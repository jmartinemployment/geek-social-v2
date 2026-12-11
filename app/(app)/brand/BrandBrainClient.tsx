"use client";

import { useActionState, useState, useTransition } from "react";
import {
  addBrandFact,
  addBrandRule,
  removeBrandRule,
  saveBrandDesignTokens,
  saveBrandProfile,
  setBrandFactStatus,
} from "@/app/(app)/brand/actions";
import { useToast } from "@/components/Toaster";
import { Time } from "@/components/Time";
import { Badge, ErrorNote, Notice, Panel, buttonClass, counted, fieldClass, labelClass, tableClass } from "@/components/ui";
import {
  CAROUSEL_ASPECT_RATIOS,
  CAROUSEL_LOGO_PLACEMENTS,
  CAROUSEL_RENDER_LIMITS,
  bestInkOn,
  contrastRatio,
  isValidHexColor,
  logoPlacementLabel,
  meetsBodyAA,
  meetsHeadlineAA,
  parseBrandDesignTokens,
  validateBrandDesignTokens,
  type BrandDesignTokens,
} from "@/lib/carousel-layout";
import {
  BRAND_FACT_CATEGORIES,
  BRAND_PLATFORMS,
  BRAND_RULE_SEVERITIES,
  BRAND_RULE_TYPES,
  brandFactCategoryLabel,
  brandRuleTypeLabel,
  type BrandFact,
  type BrandPolicyRule,
  type BrandProfile,
} from "@/lib/geekapi/brand-types";
import { canApproveBrandFacts, canManageBrandBrain, canProposeBrandFacts, roleLabel } from "@/lib/geekapi/team-types";
import { platformWords } from "@/lib/words";

export function BrandProfileForm({ profile, role }: { profile: BrandProfile | null; role: string }) {
  const editable = canManageBrandBrain(role);
  const toast = useToast();
  const [result, submit, pending] = useActionState(async (prev: Awaited<ReturnType<typeof saveBrandProfile>> | null, form: FormData) => {
    const answer = await saveBrandProfile(prev, form);
    if (answer.ok) toast.success(answer.message ?? "Saved.");
    return answer;
  }, null);

  return (
    <Panel
      title="Brand profile"
      help={
        editable
          ? "Used by the copy guardrail and every content run. Canonical brand name is checked literally when canonical spelling rules are active."
          : `Signed in as ${roleLabel(role)}. Only workspace owners and admins can edit the brand profile.`
      }
    >
      <form action={submit} className="grid gap-4">
        <fieldset disabled={!editable || pending} className="grid gap-4 md:grid-cols-2 disabled:opacity-75">
          <div className="space-y-1">
            <label htmlFor="brand-display-name" className={labelClass}>
              Display name
            </label>
            <input
              id="brand-display-name"
              name="displayName"
              required
              maxLength={120}
              defaultValue={profile?.displayName ?? ""}
              placeholder="Geek @ Your Spot"
              className={fieldClass}
            />
          </div>
          <div className="space-y-1">
            <label htmlFor="brand-canonical-name" className={labelClass}>
              Canonical brand spelling
            </label>
            <input
              id="brand-canonical-name"
              name="canonicalBrandName"
              required
              maxLength={120}
              defaultValue={profile?.canonicalBrandName ?? ""}
              placeholder="Geek @ Your Spot"
              className={fieldClass}
            />
          </div>
          <div className="space-y-1">
            <label htmlFor="brand-canonical-domain" className={labelClass}>
              Primary domain
            </label>
            <input
              id="brand-canonical-domain"
              name="canonicalDomain"
              maxLength={255}
              defaultValue={profile?.canonicalDomain ?? ""}
              placeholder="geekatyourspot.com"
              className={fieldClass}
            />
          </div>
          <div className="space-y-1">
            <label htmlFor="brand-primary-cta-text" className={labelClass}>
              Default call to action text
            </label>
            <input
              id="brand-primary-cta-text"
              name="primaryCtaText"
              maxLength={240}
              defaultValue={profile?.primaryCtaText ?? ""}
              placeholder="Book a walkthrough"
              className={fieldClass}
            />
          </div>
          <div className="space-y-1 md:col-span-2">
            <label htmlFor="brand-primary-cta-url" className={labelClass}>
              Default call to action URL
            </label>
            <input
              id="brand-primary-cta-url"
              name="primaryCtaUrl"
              type="url"
              maxLength={2048}
              defaultValue={profile?.primaryCtaUrl ?? ""}
              placeholder="https://geekatyourspot.com/contact"
              className={fieldClass}
            />
          </div>
        </fieldset>
        {result && !result.ok ? <ErrorNote message={result.error} /> : null}
        {editable ? (
          <div className="flex items-center justify-between gap-3">
            <button type="submit" disabled={pending} className={buttonClass.primary}>
              {pending ? "Saving…" : profile ? "Save brand profile" : "Create brand profile"}
            </button>
            {profile ? (
              <span className="text-xs text-soft">
                Version {profile.version}, updated <Time value={profile.updatedAt} />
              </span>
            ) : null}
          </div>
        ) : null}
      </form>
    </Panel>
  );
}

export function BrandDesignTokensSection({ profile, role }: { profile: BrandProfile | null; role: string }) {
  const editable = canManageBrandBrain(role);
  const toast = useToast();
  const [tokens, setTokens] = useState<BrandDesignTokens>(() => parseBrandDesignTokens(profile?.brandDesignTokensJson));
  const [result, submit, pending] = useActionState(async (prev: Awaited<ReturnType<typeof saveBrandDesignTokens>> | null, form: FormData) => {
    const answer = await saveBrandDesignTokens(prev, form);
    if (answer.ok) toast.success(answer.message ?? "Saved.");
    return answer;
  }, null);

  const violations = validateBrandDesignTokens(tokens);
  const bodyRatio = isValidHexColor(tokens.textHex) && isValidHexColor(tokens.backgroundHex)
    ? contrastRatio(tokens.textHex, tokens.backgroundHex)
    : null;
  const headlineRatio = isValidHexColor(tokens.primaryHex) && isValidHexColor(tokens.backgroundHex)
    ? contrastRatio(tokens.primaryHex, tokens.backgroundHex)
    : null;
  const coverInk = bestInkOn(tokens.primaryHex);
  const coverRatio = isValidHexColor(tokens.primaryHex) ? contrastRatio(coverInk, tokens.primaryHex) : null;
  const accentInk = bestInkOn(tokens.accentHex);
  const accentRatio = isValidHexColor(tokens.accentHex) ? contrastRatio(accentInk, tokens.accentHex) : null;

  const setColor = (key: "primaryHex" | "secondaryHex" | "accentHex" | "backgroundHex" | "textHex") => (value: string) =>
    setTokens((prev) => ({ ...prev, [key]: value.toUpperCase() }));

  const colorFields: Array<{ key: "primaryHex" | "secondaryHex" | "accentHex" | "backgroundHex" | "textHex"; label: string }> = [
    { key: "primaryHex", label: "Primary color (cover & headers)" },
    { key: "secondaryHex", label: "Secondary color (borders & labels)" },
    { key: "accentHex", label: "Accent color (CTA & callouts)" },
    { key: "backgroundHex", label: "Slide background" },
    { key: "textHex", label: "Body text color" },
  ];

  return (
    <Panel
      title="Brand design tokens"
      help={
        editable
          ? "Applied deterministically to LinkedIn PDF and Instagram multi-image carousels. Body text must meet WCAG AA 4.50:1 and large display headlines 3.00:1."
          : `Signed in as ${roleLabel(role)}. Only workspace owners and admins can edit design tokens.`
      }
    >
      {!profile ? (
        <Notice tone="warn">Save your brand profile above before customizing Brand Design Tokens.</Notice>
      ) : (
        <form action={submit} className="space-y-5">
          <input type="hidden" name="displayName" value={profile.displayName} />
          <input type="hidden" name="canonicalBrandName" value={profile.canonicalBrandName} />
          <input type="hidden" name="canonicalDomain" value={profile.canonicalDomain ?? ""} />
          <input type="hidden" name="primaryCtaText" value={profile.primaryCtaText ?? ""} />
          <input type="hidden" name="primaryCtaUrl" value={profile.primaryCtaUrl ?? ""} />

          <fieldset disabled={!editable || pending} className="grid gap-4 md:grid-cols-3 disabled:opacity-75">
            {colorFields.map(({ key, label }) => {
              const value = tokens[key];
              const pickerValue = isValidHexColor(value) ? value : "#0B162A";
              return (
                <div key={key} className="space-y-1">
                  <label htmlFor={`token-${key}`} className={labelClass}>
                    {label}
                  </label>
                  <div className="flex items-center gap-2">
                    <input
                      type="color"
                      aria-label={`${label} swatch`}
                      value={pickerValue}
                      onChange={(event) => setColor(key)(event.currentTarget.value)}
                      className="h-10 w-12 cursor-pointer rounded-[3px] border border-field bg-white p-1"
                    />
                    <input
                      id={`token-${key}`}
                      name={key}
                      value={value}
                      maxLength={7}
                      onChange={(event) => setColor(key)(event.currentTarget.value)}
                      className={`${fieldClass} font-mono`}
                    />
                  </div>
                </div>
              );
            })}

            <div className="space-y-1">
              <label htmlFor="token-safeMarginPx" className={labelClass}>
                Safe margin ({CAROUSEL_RENDER_LIMITS.safeMarginMinPx} to {CAROUSEL_RENDER_LIMITS.safeMarginMaxPx} px)
              </label>
              <input
                id="token-safeMarginPx"
                name="safeMarginPx"
                type="number"
                min={CAROUSEL_RENDER_LIMITS.safeMarginMinPx}
                max={CAROUSEL_RENDER_LIMITS.safeMarginMaxPx}
                value={tokens.safeMarginPx}
                onChange={(event) =>
                  setTokens((prev) => ({
                    ...prev,
                    safeMarginPx: Number.parseInt(event.currentTarget.value || "88", 10),
                  }))
                }
                className={fieldClass}
              />
            </div>

            <div className="space-y-1">
              <label htmlFor="token-defaultCarouselAspectRatio" className={labelClass}>
                Default carousel aspect ratio
              </label>
              <select
                id="token-defaultCarouselAspectRatio"
                name="defaultCarouselAspectRatio"
                value={tokens.defaultCarouselAspectRatio}
                onChange={(event) => setTokens((prev) => ({ ...prev, defaultCarouselAspectRatio: event.currentTarget.value }))}
                className={fieldClass}
              >
                {CAROUSEL_ASPECT_RATIOS.map((ratio) => (
                  <option key={ratio} value={ratio}>
                    {ratio === "4:5" ? "4:5 Portrait (1080x1350)" : "1:1 Square (1080x1080)"}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1">
              <label htmlFor="token-logoPlacement" className={labelClass}>
                Logo placement
              </label>
              <select
                id="token-logoPlacement"
                name="logoPlacement"
                value={tokens.logoPlacement}
                onChange={(event) => setTokens((prev) => ({ ...prev, logoPlacement: event.currentTarget.value }))}
                className={fieldClass}
              >
                {CAROUSEL_LOGO_PLACEMENTS.map((placement) => (
                  <option key={placement} value={placement}>
                    {logoPlacementLabel(placement)}
                  </option>
                ))}
              </select>
            </div>
          </fieldset>

          <div className="grid gap-4 lg:grid-cols-2">
            <div className="border border-line">
              <div className="border-b border-line bg-ground px-4 py-2 text-xs font-semibold text-soft">
                Live WCAG AA contrast checks
              </div>
              <table className={tableClass.table}>
                <tbody>
                  <tr>
                    <td className={tableClass.cell}>Body text on background (&gt;= 4.50:1)</td>
                    <td className={`${tableClass.cell} font-mono text-xs`}>{bodyRatio !== null ? `${bodyRatio.toFixed(2)}:1` : "Invalid hex"}</td>
                    <td className={`${tableClass.cell} text-right`}>
                      <Badge tone={bodyRatio !== null && meetsBodyAA(bodyRatio) ? "good" : "bad"}>
                        {bodyRatio !== null && meetsBodyAA(bodyRatio) ? "AA pass" : "Below AA"}
                      </Badge>
                    </td>
                  </tr>
                  <tr>
                    <td className={tableClass.cell}>Primary headline on background (&gt;= 3.00:1)</td>
                    <td className={`${tableClass.cell} font-mono text-xs`}>{headlineRatio !== null ? `${headlineRatio.toFixed(2)}:1` : "Invalid hex"}</td>
                    <td className={`${tableClass.cell} text-right`}>
                      <Badge tone={headlineRatio !== null && meetsHeadlineAA(headlineRatio) ? "good" : "bad"}>
                        {headlineRatio !== null && meetsHeadlineAA(headlineRatio) ? "AA pass" : "Below AA"}
                      </Badge>
                    </td>
                  </tr>
                  <tr>
                    <td className={tableClass.cell}>Cover ink on primary surface (&gt;= 4.50:1)</td>
                    <td className={`${tableClass.cell} font-mono text-xs`}>{coverRatio !== null ? `${coverRatio.toFixed(2)}:1` : "Invalid hex"}</td>
                    <td className={`${tableClass.cell} text-right`}>
                      <Badge tone={coverRatio !== null && meetsBodyAA(coverRatio) ? "good" : "bad"}>
                        {coverRatio !== null && meetsBodyAA(coverRatio) ? "AA pass" : "Below AA"}
                      </Badge>
                    </td>
                  </tr>
                  <tr className="last:[&>td]:border-b-0">
                    <td className={tableClass.cell}>Accent callout contrast (&gt;= 3.00:1)</td>
                    <td className={`${tableClass.cell} font-mono text-xs`}>{accentRatio !== null ? `${accentRatio.toFixed(2)}:1` : "Invalid hex"}</td>
                    <td className={`${tableClass.cell} text-right`}>
                      <Badge tone={accentRatio !== null && meetsHeadlineAA(accentRatio) ? "good" : "bad"}>
                        {accentRatio !== null && meetsHeadlineAA(accentRatio) ? "AA pass" : "Below AA"}
                      </Badge>
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>

            <div className="grid grid-cols-2 gap-3 border border-line bg-ground p-4">
              <div
                className="flex flex-col justify-between border border-line p-4"
                style={{ backgroundColor: isValidHexColor(tokens.primaryHex) ? tokens.primaryHex : "#0B162A", color: coverInk }}
              >
                <div className="h-1.5 w-10" style={{ backgroundColor: isValidHexColor(tokens.accentHex) ? tokens.accentHex : "#C83803" }} />
                <p className="mt-3 font-heading text-sm font-bold leading-snug">Cover slide preview</p>
                <p className="mt-2 text-xs opacity-90">{profile.canonicalBrandName}</p>
              </div>
              <div
                className="flex flex-col justify-between border border-line p-4"
                style={{
                  backgroundColor: isValidHexColor(tokens.backgroundHex) ? tokens.backgroundHex : "#FFFFFF",
                  color: isValidHexColor(tokens.textHex) ? tokens.textHex : "#0B162A",
                }}
              >
                <p className="font-heading text-sm font-bold" style={{ color: isValidHexColor(tokens.primaryHex) ? tokens.primaryHex : "#0B162A" }}>
                  Interior slide
                </p>
                <p className="mt-2 text-xs leading-relaxed">Body text rendered at 28pt minimum floor.</p>
                <span
                  className="mt-3 inline-block px-2 py-1 text-center text-xs font-bold"
                  style={{ backgroundColor: isValidHexColor(tokens.accentHex) ? tokens.accentHex : "#C83803", color: accentInk }}
                >
                  Call to action
                </span>
              </div>
            </div>
          </div>

          {violations.length > 0 ? <ErrorNote message={violations.map((v) => v.message).join(" ")} /> : null}
          {result && !result.ok ? <ErrorNote message={result.error} /> : null}

          {editable ? (
            <button type="submit" disabled={pending || violations.length > 0} className={buttonClass.primary}>
              {pending ? "Saving design tokens…" : "Save design tokens"}
            </button>
          ) : null}
        </form>
      )}
    </Panel>
  );
}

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
                placeholder="e.g. \\bSMBs?\\b or geekatyourspot.com"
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
