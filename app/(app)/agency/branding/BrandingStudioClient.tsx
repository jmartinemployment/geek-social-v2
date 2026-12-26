"use client";

import { useState, useTransition, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  addPortalDomainAction,
  removePortalDomainAction,
  saveAgencyPortalAction,
  verifyPortalDomainAction,
} from "@/app/(app)/agency/branding/actions";
import { useToast } from "@/components/Toaster";
import { Badge, ErrorNote, Notice, Panel, buttonClass, fieldClass, labelClass } from "@/components/ui";
import {
  contrastRatio,
  parseDnsVerification,
  type AgencyPortalAlias,
  type AgencyPortalView,
} from "@/lib/geekapi/agency-types";

export function BrandingStudioClient({ initial }: { initial: AgencyPortalView }) {
  const [portal, setPortal] = useState(initial.portal);
  const [aliases, setAliases] = useState<AgencyPortalAlias[]>(initial.aliases);
  const [plan] = useState(initial.plan);

  const [slug, setSlug] = useState(portal.slug);
  const [appName, setAppName] = useState(portal.appName);
  const [companyLegalName, setCompanyLegalName] = useState(portal.companyLegalName);
  const [tagline, setTagline] = useState(portal.tagline);
  const [logoLightUrl, setLogoLightUrl] = useState(portal.logoLightUrl ?? "");
  const [logoDarkUrl, setLogoDarkUrl] = useState(portal.logoDarkUrl ?? "");
  const [faviconUrl, setFaviconUrl] = useState(portal.faviconUrl ?? "");
  const [primaryColor, setPrimaryColor] = useState(portal.primaryColor);
  const [accentColor, setAccentColor] = useState(portal.accentColor);
  const [groundColor, setGroundColor] = useState(portal.groundColor);
  const [supportEmail, setSupportEmail] = useState(portal.supportEmail);
  const [marketingUrl, setMarketingUrl] = useState(portal.marketingUrl ?? "");
  const [privacyUrl, setPrivacyUrl] = useState(portal.privacyUrl ?? "");
  const [termsUrl, setTermsUrl] = useState(portal.termsUrl ?? "");
  const [hidePoweredBy, setHidePoweredBy] = useState(portal.hidePoweredBy);

  const [newDomain, setNewDomain] = useState("");
  const [saveError, setSaveError] = useState<string | null>(null);
  const [domainError, setDomainError] = useState<string | null>(null);
  const [saving, startSave] = useTransition();
  const [domainBusy, startDomain] = useTransition();

  const router = useRouter();
  const toast = useToast();

  const primaryOnWhite = contrastRatio(primaryColor, "#ffffff");
  const primaryOnGround = contrastRatio(primaryColor, groundColor);
  const accentOnWhite = contrastRatio(accentColor, "#ffffff");

  const onSaveBranding = (e: FormEvent) => {
    e.preventDefault();
    setSaveError(null);
    startSave(async () => {
      const res = await saveAgencyPortalAction({
        slug: slug.trim().toLowerCase(),
        appName: appName.trim(),
        companyLegalName: companyLegalName.trim(),
        tagline: tagline.trim(),
        logoLightUrl: logoLightUrl.trim() || null,
        logoDarkUrl: logoDarkUrl.trim() || null,
        faviconUrl: faviconUrl.trim() || null,
        primaryColor: primaryColor.trim(),
        accentColor: accentColor.trim(),
        groundColor: groundColor.trim(),
        supportEmail: supportEmail.trim(),
        marketingUrl: marketingUrl.trim() || null,
        privacyUrl: privacyUrl.trim() || null,
        termsUrl: termsUrl.trim() || null,
        hidePoweredBy,
      });
      if (res.ok) {
        setPortal(res.data.portal);
        setAliases(res.data.aliases);
        toast.success(res.message);
        router.refresh();
      } else {
        setSaveError(res.error);
      }
    });
  };

  const onAddDomain = (e: FormEvent) => {
    e.preventDefault();
    setDomainError(null);
    const host = newDomain.trim();
    if (!host) {
      setDomainError("Enter a custom domain such as social.youragency.com.");
      return;
    }
    startDomain(async () => {
      const res = await addPortalDomainAction(host, aliases.length === 0);
      if (res.ok) {
        setAliases((prev) => [res.data, ...prev.filter((a) => a.host !== res.data.host)]);
        setNewDomain("");
        toast.success(res.message);
        router.refresh();
      } else {
        setDomainError(res.error);
      }
    });
  };

  const onVerifyDomain = (host: string) => {
    setDomainError(null);
    startDomain(async () => {
      const res = await verifyPortalDomainAction(host, true);
      if (res.ok) {
        setAliases((prev) => prev.map((a) => (a.host === host ? res.data : a)));
        toast.success(res.message);
        router.refresh();
      } else {
        setDomainError(res.error);
      }
    });
  };

  const onRemoveDomain = (host: string) => {
    setDomainError(null);
    startDomain(async () => {
      const res = await removePortalDomainAction(host);
      if (res.ok) {
        setAliases((prev) => prev.filter((a) => a.host !== host));
        toast.success(res.message);
        router.refresh();
      } else {
        setDomainError(res.error);
      }
    });
  };

  return (
    <div className="space-y-6">
      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_360px]">
        <Panel title="White-label brand identity">
          <form onSubmit={onSaveBranding} className="space-y-5">
            {saveError ? <ErrorNote message={saveError} /> : null}

            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="brand-app-name" className={labelClass}>
                  Platform display name
                </label>
                <input
                  id="brand-app-name"
                  className={fieldClass}
                  value={appName}
                  onChange={(e) => setAppName(e.target.value)}
                  placeholder="Acme Social Studio"
                  required
                />
              </div>
              <div>
                <label htmlFor="brand-slug" className={labelClass}>
                  Portal slug
                </label>
                <input
                  id="brand-slug"
                  className={fieldClass}
                  value={slug}
                  onChange={(e) => setSlug(e.target.value)}
                  placeholder="acme-social"
                  required
                />
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="brand-legal-name" className={labelClass}>
                  Legal company name
                </label>
                <input
                  id="brand-legal-name"
                  className={fieldClass}
                  value={companyLegalName}
                  onChange={(e) => setCompanyLegalName(e.target.value)}
                  placeholder="Acme Digital LLC"
                  required
                />
              </div>
              <div>
                <label htmlFor="brand-support-email" className={labelClass}>
                  Support email
                </label>
                <input
                  id="brand-support-email"
                  type="email"
                  className={fieldClass}
                  value={supportEmail}
                  onChange={(e) => setSupportEmail(e.target.value)}
                  placeholder="support@youragency.com"
                />
              </div>
            </div>

            <div>
              <label htmlFor="brand-tagline" className={labelClass}>
                Portal tagline
              </label>
              <input
                id="brand-tagline"
                className={fieldClass}
                value={tagline}
                onChange={(e) => setTagline(e.target.value)}
                placeholder="White-label social publishing and client approval portal."
              />
            </div>

            <div className="grid gap-4 sm:grid-cols-3">
              <div>
                <label htmlFor="brand-primary" className={labelClass}>
                  Primary color
                </label>
                <div className="mt-1 flex items-center gap-2">
                  <input
                    type="color"
                    aria-label="Primary color picker"
                    value={/^#[0-9a-fA-F]{6}$/.test(primaryColor) ? primaryColor : "#0b162a"}
                    onChange={(e) => setPrimaryColor(e.target.value)}
                    className="h-9 w-11 cursor-pointer rounded border border-line bg-white p-0.5"
                  />
                  <input
                    id="brand-primary"
                    className={`${fieldClass} font-mono`}
                    value={primaryColor}
                    onChange={(e) => setPrimaryColor(e.target.value)}
                  />
                </div>
                {primaryOnWhite !== null ? (
                  <p className={`mt-1 text-xs ${primaryOnWhite >= 4.5 ? "text-emerald-700" : "text-amber-700"}`}>
                    vs white: {primaryOnWhite}:1 ({primaryOnWhite >= 4.5 ? "WCAG AA pass" : "Low contrast"})
                  </p>
                ) : null}
              </div>

              <div>
                <label htmlFor="brand-accent" className={labelClass}>
                  Accent color
                </label>
                <div className="mt-1 flex items-center gap-2">
                  <input
                    type="color"
                    aria-label="Accent color picker"
                    value={/^#[0-9a-fA-F]{6}$/.test(accentColor) ? accentColor : "#1565c0"}
                    onChange={(e) => setAccentColor(e.target.value)}
                    className="h-9 w-11 cursor-pointer rounded border border-line bg-white p-0.5"
                  />
                  <input
                    id="brand-accent"
                    className={`${fieldClass} font-mono`}
                    value={accentColor}
                    onChange={(e) => setAccentColor(e.target.value)}
                  />
                </div>
                {accentOnWhite !== null ? (
                  <p className={`mt-1 text-xs ${accentOnWhite >= 4.5 ? "text-emerald-700" : "text-amber-700"}`}>
                    vs white: {accentOnWhite}:1 ({accentOnWhite >= 4.5 ? "WCAG AA pass" : "Check contrast"})
                  </p>
                ) : null}
              </div>

              <div>
                <label htmlFor="brand-ground" className={labelClass}>
                  Background ground
                </label>
                <div className="mt-1 flex items-center gap-2">
                  <input
                    type="color"
                    aria-label="Ground color picker"
                    value={/^#[0-9a-fA-F]{6}$/.test(groundColor) ? groundColor : "#f8f9fb"}
                    onChange={(e) => setGroundColor(e.target.value)}
                    className="h-9 w-11 cursor-pointer rounded border border-line bg-white p-0.5"
                  />
                  <input
                    id="brand-ground"
                    className={`${fieldClass} font-mono`}
                    value={groundColor}
                    onChange={(e) => setGroundColor(e.target.value)}
                  />
                </div>
                {primaryOnGround !== null ? (
                  <p className={`mt-1 text-xs ${primaryOnGround >= 4.5 ? "text-emerald-700" : "text-amber-700"}`}>
                    Primary on ground: {primaryOnGround}:1
                  </p>
                ) : null}
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-3">
              <div>
                <label htmlFor="brand-logo-light" className={labelClass}>
                  Light logo URL
                </label>
                <input
                  id="brand-logo-light"
                  className={fieldClass}
                  value={logoLightUrl}
                  onChange={(e) => setLogoLightUrl(e.target.value)}
                  placeholder="https://cdn.youragency.com/logo.svg"
                />
              </div>
              <div>
                <label htmlFor="brand-logo-dark" className={labelClass}>
                  Dark logo URL
                </label>
                <input
                  id="brand-logo-dark"
                  className={fieldClass}
                  value={logoDarkUrl}
                  onChange={(e) => setLogoDarkUrl(e.target.value)}
                  placeholder="https://cdn.youragency.com/logo-white.svg"
                />
              </div>
              <div>
                <label htmlFor="brand-favicon" className={labelClass}>
                  Favicon URL
                </label>
                <input
                  id="brand-favicon"
                  className={fieldClass}
                  value={faviconUrl}
                  onChange={(e) => setFaviconUrl(e.target.value)}
                  placeholder="https://cdn.youragency.com/favicon.png"
                />
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-3">
              <div>
                <label htmlFor="brand-marketing-url" className={labelClass}>
                  Marketing site URL
                </label>
                <input
                  id="brand-marketing-url"
                  className={fieldClass}
                  value={marketingUrl}
                  onChange={(e) => setMarketingUrl(e.target.value)}
                  placeholder="https://youragency.com"
                />
              </div>
              <div>
                <label htmlFor="brand-privacy-url" className={labelClass}>
                  Privacy policy URL
                </label>
                <input
                  id="brand-privacy-url"
                  className={fieldClass}
                  value={privacyUrl}
                  onChange={(e) => setPrivacyUrl(e.target.value)}
                  placeholder="/privacy"
                />
              </div>
              <div>
                <label htmlFor="brand-terms-url" className={labelClass}>
                  Terms of service URL
                </label>
                <input
                  id="brand-terms-url"
                  className={fieldClass}
                  value={termsUrl}
                  onChange={(e) => setTermsUrl(e.target.value)}
                  placeholder="/terms"
                />
              </div>
            </div>

            <div className="flex items-start gap-3 rounded-lg border border-line bg-surface/60 p-3.5">
              <input
                id="brand-hide-powered"
                type="checkbox"
                checked={hidePoweredBy}
                disabled={!plan.allowHidePoweredBy}
                onChange={(e) => setHidePoweredBy(e.target.checked)}
                className="mt-1 h-4 w-4 rounded border-line"
              />
              <div className="text-sm">
                <label htmlFor="brand-hide-powered" className="font-medium text-ink">
                  Hide platform footer attribution
                </label>
                <p className="text-xs text-soft">
                  {plan.allowHidePoweredBy
                    ? "Removes default vendor attribution on client review portals and login screens."
                    : `Included on Growth and Agency White-Label plans (current plan: ${plan.displayName}).`}
                </p>
              </div>
            </div>

            <div className="flex justify-end">
              <button type="submit" disabled={saving} className={buttonClass.primary}>
                {saving ? "Saving branding..." : "Save white-label branding"}
              </button>
            </div>
          </form>
        </Panel>

        <div className="space-y-6">
          <Panel title="Live portal preview">
            <div className="overflow-hidden rounded-lg border border-line" style={{ backgroundColor: groundColor }}>
              <div
                className="flex items-center justify-between px-4 py-3 text-white"
                style={{ backgroundColor: primaryColor }}
              >
                <span className="font-heading text-sm font-bold">{appName || "Agency Social Studio"}</span>
                <span
                  className="rounded-md px-2.5 py-1 text-xs font-semibold text-white"
                  style={{ backgroundColor: accentColor }}
                >
                  Approve draft
                </span>
              </div>
              <div className="space-y-2 p-4">
                <p className="text-sm font-semibold text-ink">{companyLegalName || "Your Agency LLC"}</p>
                <p className="text-xs text-soft">{tagline || "Client social publishing & approvals"}</p>
                <p className="pt-2 text-[11px] text-soft">
                  Support: {supportEmail || "support@youragency.com"}
                </p>
                {!hidePoweredBy ? (
                  <p className="border-t border-line pt-2 text-[11px] text-soft">Powered by Social Studio</p>
                ) : (
                  <p className="border-t border-line pt-2 text-[11px] text-emerald-700">100% white-label footer active</p>
                )}
              </div>
            </div>
          </Panel>

          <Panel title="Custom white-label domains">
            {!plan.allowCustomDomain ? (
              <Notice tone="warn">
                Custom domains require the Agency White-Label or Enterprise plan (current plan: {plan.displayName}).{" "}
                <Link href="/agency/billing" className="font-semibold underline">
                  Upgrade plan
                </Link>
              </Notice>
            ) : (
              <div className="space-y-4">
                {domainError ? <ErrorNote message={domainError} /> : null}
                <form onSubmit={onAddDomain} className="flex gap-2">
                  <input
                    className={fieldClass}
                    value={newDomain}
                    onChange={(e) => setNewDomain(e.target.value)}
                    placeholder="social.youragency.com"
                    aria-label="Custom domain hostname"
                  />
                  <button type="submit" disabled={domainBusy} className={buttonClass.primary}>
                    Add
                  </button>
                </form>

                {aliases.length === 0 ? (
                  <p className="text-xs text-soft">
                    Add your agency subdomain (e.g. social.youragency.com) and point a CNAME record to{" "}
                    <code className="font-mono">cname.vercel-dns.com</code>.
                  </p>
                ) : (
                  <ul className="space-y-3">
                    {aliases.map((alias) => {
                      const records = parseDnsVerification(alias.verificationJson, alias.host);
                      return (
                        <li key={alias.id} className="rounded-lg border border-line bg-surface/50 p-3 text-xs">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="font-mono font-semibold text-ink">{alias.host}</span>
                            <Badge tone={alias.verifiedAt ? "good" : "warn"}>
                              {alias.verifiedAt ? "Verified" : "Pending DNS"}
                            </Badge>
                          </div>
                          {!alias.verifiedAt ? (
                            <div className="mt-2 space-y-1 rounded border border-line bg-white p-2 font-mono text-[11px]">
                              {records.map((rec, idx) => (
                                <div key={idx}>
                                  {rec.type} {rec.domain} -&gt; {rec.value}
                                </div>
                              ))}
                            </div>
                          ) : null}
                          <div className="mt-2.5 flex flex-wrap gap-2">
                            {!alias.verifiedAt ? (
                              <button
                                type="button"
                                disabled={domainBusy}
                                onClick={() => onVerifyDomain(alias.host)}
                                className={buttonClass.secondary}
                              >
                                Verify DNS
                              </button>
                            ) : null}
                            <button
                              type="button"
                              disabled={domainBusy}
                              onClick={() => onRemoveDomain(alias.host)}
                              className={buttonClass.danger}
                            >
                              Remove
                            </button>
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>
            )}
          </Panel>
        </div>
      </div>
    </div>
  );
}
