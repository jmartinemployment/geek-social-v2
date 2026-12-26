"use client";

import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { brandCssVars, getTenantBrand, type TenantBrand } from "@/lib/tenant/brand-config";

const TenantBrandContext = createContext<TenantBrand>(getTenantBrand());
const BrandSetterContext = createContext<((brand: TenantBrand) => void) | null>(null);

export function useTenantBrand(): TenantBrand {
  return useContext(TenantBrandContext);
}

/**
 * Provides the active white-label TenantBrand and applies its CSS custom properties
 * (`--brand-primary`, `--brand-accent`, `--brand-ground`) to the subtree.
 * Supports progressive host-resolved overrides hydrated inside a Suspense boundary.
 */
export function BrandThemeProvider({
  brand,
  children,
}: {
  brand: TenantBrand;
  children: ReactNode;
}) {
  const [activeBrand, setActiveBrand] = useState<TenantBrand>(brand);

  return (
    <BrandSetterContext.Provider value={setActiveBrand}>
      <TenantBrandContext.Provider value={activeBrand}>
        <div style={brandCssVars(activeBrand)} className="flex min-h-screen flex-col">
          {children}
        </div>
      </TenantBrandContext.Provider>
    </BrandSetterContext.Provider>
  );
}

/** Client applier rendered inside a Suspense boundary when a custom white-label host resolves a DB portal brand. */
export function BrandOverrideApplier({ brand }: { brand: TenantBrand }) {
  const setBrand = useContext(BrandSetterContext);
  useEffect(() => {
    setBrand?.(brand);
  }, [brand, setBrand]);
  return null;
}
