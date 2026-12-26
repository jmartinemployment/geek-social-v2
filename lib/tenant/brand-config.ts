/**
 * White-label tenant brand configuration.
 * All app chrome (navbar, sidebar, metadata, client portal, legal links, theme colors)
 * reads from TenantBrand so zero customer-facing UI hard-codes a single vendor brand.
 */
export interface TenantBrand {
  slug: string;
  appName: string;
  companyLegalName: string;
  tagline: string;
  logoLightUrl: string;
  logoDarkUrl: string;
  faviconUrl: string | null;
  primaryColor: string;
  accentColor: string;
  groundColor: string;
  supportEmail: string;
  marketingUrl: string | null;
  privacyUrl: string | null;
  termsUrl: string | null;
  hidePoweredBy: boolean;
}

const HEX_COLOR = /^#[0-9a-fA-F]{6}$/;

function safeHex(raw: string | undefined, fallback: string): string {
  return raw && HEX_COLOR.test(raw.trim()) ? raw.trim() : fallback;
}

function safeUrl(raw: string | undefined, fallback: string | null): string | null {
  if (!raw || !raw.trim()) return fallback;
  const trimmed = raw.trim();
  if (trimmed.startsWith("/") || /^https?:\/\//i.test(trimmed)) return trimmed;
  return fallback;
}

/**
 * Resolves the active white-label brand from environment overrides with safe defaults.
 * Ready for host-based / workspace-store lookup when multi-domain agency branding is enabled.
 */
export function getTenantBrand(overrides?: Partial<TenantBrand>): TenantBrand {
  const base: TenantBrand = {
    slug: process.env.NEXT_PUBLIC_BRAND_SLUG?.trim() || "default",
    appName: process.env.NEXT_PUBLIC_BRAND_NAME?.trim() || "Social Studio",
    companyLegalName: process.env.NEXT_PUBLIC_BRAND_LEGAL_NAME?.trim() || "Geek @ Your Spot LLC",
    tagline:
      process.env.NEXT_PUBLIC_BRAND_TAGLINE?.trim() ||
      "Create, schedule, and respond across every social channel from one workspace.",
    logoLightUrl: safeUrl(process.env.NEXT_PUBLIC_BRAND_LOGO_LIGHT, "/GeekAtYourSpot.svg") ?? "/GeekAtYourSpot.svg",
    logoDarkUrl: safeUrl(process.env.NEXT_PUBLIC_BRAND_LOGO_DARK, "/GeekAtYourSpotWhite.svg") ?? "/GeekAtYourSpotWhite.svg",
    faviconUrl: safeUrl(process.env.NEXT_PUBLIC_BRAND_FAVICON, null),
    primaryColor: safeHex(process.env.NEXT_PUBLIC_BRAND_PRIMARY, "#0b162a"),
    accentColor: safeHex(process.env.NEXT_PUBLIC_BRAND_ACCENT, "#c83803"),
    groundColor: safeHex(process.env.NEXT_PUBLIC_BRAND_GROUND, "#f5f7fb"),
    supportEmail: process.env.NEXT_PUBLIC_BRAND_SUPPORT_EMAIL?.trim() || "support@geekatyourspot.com",
    marketingUrl: safeUrl(process.env.NEXT_PUBLIC_BRAND_MARKETING_URL, null),
    privacyUrl: safeUrl(process.env.NEXT_PUBLIC_BRAND_PRIVACY_URL, "/privacy"),
    termsUrl: safeUrl(process.env.NEXT_PUBLIC_BRAND_TERMS_URL, "/terms"),
    hidePoweredBy: process.env.NEXT_PUBLIC_BRAND_HIDE_POWERED_BY === "true",
  };

  if (!overrides) return base;
  return {
    ...base,
    ...overrides,
    slug: overrides.slug?.trim() || base.slug,
    appName: overrides.appName?.trim() || base.appName,
    companyLegalName: overrides.companyLegalName?.trim() || base.companyLegalName,
    tagline: overrides.tagline?.trim() || base.tagline,
    logoLightUrl: safeUrl(overrides.logoLightUrl ?? undefined, base.logoLightUrl) ?? base.logoLightUrl,
    logoDarkUrl: safeUrl(overrides.logoDarkUrl ?? undefined, base.logoDarkUrl) ?? base.logoDarkUrl,
    faviconUrl: safeUrl(overrides.faviconUrl ?? undefined, base.faviconUrl),
    primaryColor: safeHex(overrides.primaryColor, base.primaryColor),
    accentColor: safeHex(overrides.accentColor, base.accentColor),
    groundColor: safeHex(overrides.groundColor, base.groundColor),
    supportEmail: overrides.supportEmail?.trim() || base.supportEmail,
    marketingUrl: safeUrl(overrides.marketingUrl ?? undefined, base.marketingUrl),
    privacyUrl: safeUrl(overrides.privacyUrl ?? undefined, base.privacyUrl),
    termsUrl: safeUrl(overrides.termsUrl ?? undefined, base.termsUrl),
    hidePoweredBy: overrides.hidePoweredBy ?? base.hidePoweredBy,
  };
}

/** Builds the inline CSS custom-property map applied at the app shell root. */
export function brandCssVars(brand: TenantBrand): Record<string, string> {
  return {
    "--brand-primary": brand.primaryColor,
    "--brand-accent": brand.accentColor,
    "--brand-ground": brand.groundColor,
  };
}
