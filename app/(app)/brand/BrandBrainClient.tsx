"use client";

import { useActionState } from "react";
import { saveBrandProfile } from "@/app/(app)/brand/actions";
import { useToast } from "@/components/Toaster";
import { Time } from "@/components/Time";
import { ErrorNote, Panel, buttonClass, fieldClass, labelClass } from "@/components/ui";
import type { BrandProfile } from "@/lib/geekapi/brand-types";
import { canManageBrandBrain, roleLabel } from "@/lib/geekapi/team-types";

export { BrandDesignTokensSection } from "@/app/(app)/brand/BrandDesignTokensSection";
export { PolicyRulesSection } from "@/app/(app)/brand/PolicyRulesSection";
export { BrandFactsSection } from "@/app/(app)/brand/BrandFactsSection";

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
              placeholder="Your brand name"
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
              placeholder="Your brand name"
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
              placeholder="example.com"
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
              placeholder="https://example.com/contact"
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
