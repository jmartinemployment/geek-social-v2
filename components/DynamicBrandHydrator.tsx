import { headers } from "next/headers";
import { BrandOverrideApplier } from "@/components/BrandThemeProvider";
import { fetchPublicPortalBrand } from "@/lib/geekapi/public-review";
import { getTenantBrand } from "@/lib/tenant/brand-config";

/**
 * Async Server Component rendered inside <Suspense fallback={null}> at the root layout.
 * Reads the incoming request host and resolves verified custom white-label agency portal branding
 * from GeekAPI without breaking Next.js 16 Cache Components static prerendering.
 */
export async function DynamicBrandHydrator() {
  if (!process.env.GEEK_API_URL?.trim()) return null;

  const hdrs = await headers();
  const rawHost = hdrs.get("x-forwarded-host") ?? hdrs.get("host") ?? "";
  const host = rawHost.split(",")[0]?.trim() ?? "";
  if (!host) return null;

  const remote = await fetchPublicPortalBrand(host);
  if (!remote) return null;

  const merged = getTenantBrand({
    slug: remote.slug,
    appName: remote.appName,
    companyLegalName: remote.companyLegalName,
    tagline: remote.tagline,
    logoLightUrl: remote.logoLightUrl ?? undefined,
    logoDarkUrl: remote.logoDarkUrl ?? undefined,
    faviconUrl: remote.faviconUrl,
    primaryColor: remote.primaryColor,
    accentColor: remote.accentColor,
    groundColor: remote.groundColor,
    supportEmail: remote.supportEmail,
    marketingUrl: remote.marketingUrl,
    privacyUrl: remote.privacyUrl,
    termsUrl: remote.termsUrl,
    hidePoweredBy: remote.hidePoweredBy,
  });

  return <BrandOverrideApplier brand={merged} />;
}
