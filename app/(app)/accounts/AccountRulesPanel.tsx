"use client";

import { useState, useTransition } from "react";
import { setAccountRule } from "@/app/(app)/accounts/actions";
import { useToast } from "@/components/Toaster";
import { ErrorNote, buttonClass, fieldClass } from "@/components/ui";
import type { AccountRule } from "@/lib/geekapi/library-types";
import { accountPlatformWords } from "@/lib/words";

/**
 * What each kind of account takes (plans/workflow-ready-to-test.md Step 2a, Phase E): the Ad's size, format and which logo it carries,
 * and the logo's own size and format. Filled in from each network's published sizes; a row saved here is this workspace's own, and
 * every Ad posted to that kind of account from then on is drawn to it.
 */
export function AccountRulesPanel({ rules }: { rules: AccountRule[] }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[40rem] text-sm">
        <thead>
          <tr className="text-left text-soft">
            <th className="py-2 pr-3 font-semibold">Account</th>
            <th className="py-2 pr-3 font-semibold">Ad: width × height, format, logo</th>
            <th className="py-2 pr-3 font-semibold">Logo: width × height, format</th>
            <th className="py-2" />
          </tr>
        </thead>
        <tbody className="divide-y divide-border">
          {rules.map((rule) => (
            <RuleRow key={rule.accountKind} rule={rule} />
          ))}
        </tbody>
      </table>
    </div>
  );
}

function RuleRow({ rule }: { rule: AccountRule }) {
  const [draft, setDraft] = useState(rule);
  const [error, setError] = useState<string | null>(null);
  const [saving, startSaving] = useTransition();
  const toast = useToast();
  const takesAds = rule.adWidth !== null;
  const name = accountPlatformWords(rule.accountKind);
  const number = (value: string) => (value.trim() === "" ? NaN : Number(value));

  const save = () => {
    setError(null);
    startSaving(async () => {
      const result = await setAccountRule({
        accountKind: draft.accountKind,
        adWidth: draft.adWidth,
        adHeight: draft.adHeight,
        adFormat: draft.adFormat,
        adLogo: draft.adLogo,
        logoWidth: draft.logoWidth,
        logoHeight: draft.logoHeight,
        logoFormat: draft.logoFormat,
      });
      if (result.ok) toast.success(result.message ?? `Saved the rule for ${name}s.`);
      else setError(result.error);
    });
  };

  const box = `${fieldClass} w-20`;
  return (
    <tr aria-label={name} className="align-top">
      <td className="py-2 pr-3">
        <p className="font-semibold text-navy">{name}</p>
        <p className="text-xs text-soft">{rule.edited ? "Yours" : "Published default"}</p>
      </td>
      <td className="py-2 pr-3">
        {takesAds ? (
          <div className="flex flex-wrap items-center gap-1.5">
            <input aria-label={`${name} Ad width`} inputMode="numeric" className={box} value={draft.adWidth ?? ""} onChange={(e) => setDraft({ ...draft, adWidth: number(e.target.value) })} />
            <span>×</span>
            <input aria-label={`${name} Ad height`} inputMode="numeric" className={box} value={draft.adHeight ?? ""} onChange={(e) => setDraft({ ...draft, adHeight: number(e.target.value) })} />
            <select aria-label={`${name} Ad format`} className={`${fieldClass} w-auto`} value={draft.adFormat ?? "jpeg"} onChange={(e) => setDraft({ ...draft, adFormat: e.target.value as "jpeg" | "png" })}>
              <option value="jpeg">JPEG</option>
              <option value="png">PNG</option>
            </select>
            <select aria-label={`${name} Ad logo`} className={`${fieldClass} w-auto`} value={draft.adLogo ?? "white"} onChange={(e) => setDraft({ ...draft, adLogo: e.target.value as "white" | "black" })}>
              <option value="white">White logo</option>
              <option value="black">Black logo</option>
            </select>
          </div>
        ) : (
          <span className="text-soft">Takes no Ads</span>
        )}
      </td>
      <td className="py-2 pr-3">
        <div className="flex flex-wrap items-center gap-1.5">
          <input aria-label={`${name} logo width`} inputMode="numeric" className={box} value={draft.logoWidth} onChange={(e) => setDraft({ ...draft, logoWidth: number(e.target.value) })} />
          <span>×</span>
          <input aria-label={`${name} logo height`} inputMode="numeric" className={box} value={draft.logoHeight} onChange={(e) => setDraft({ ...draft, logoHeight: number(e.target.value) })} />
          <select aria-label={`${name} logo format`} className={`${fieldClass} w-auto`} value={draft.logoFormat} onChange={(e) => setDraft({ ...draft, logoFormat: e.target.value as "png" | "jpeg" })}>
            <option value="png">PNG</option>
            <option value="jpeg">JPEG</option>
          </select>
        </div>
        {error ? <ErrorNote message={error} /> : null}
      </td>
      <td className="py-2 text-right">
        <button type="button" className={buttonClass.secondary} onClick={save} disabled={saving}>
          {saving ? "Saving…" : "Save"}
        </button>
      </td>
    </tr>
  );
}
