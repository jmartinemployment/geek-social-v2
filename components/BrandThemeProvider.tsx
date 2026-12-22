"use client";

import { createContext, useContext, type ReactNode } from "react";
import { brandCssVars, getTenantBrand, type TenantBrand } from "@/lib/tenant/brand-config";

const TenantBrandContext = createContext<TenantBrand>(getTenantBrand());

export function useTenantBrand(): TenantBrand {
  return useContext(TenantBrandContext);
}

/**
 * Provides the active white-label TenantBrand and applies its CSS custom properties
 * (`--brand-primary`, `--brand-accent`, `--brand-ground`) to the subtree.
 */
export function BrandThemeProvider({
  brand,
  children,
}: {
  brand: TenantBrand;
  children: ReactNode;
}) {
  return (
    <TenantBrandContext.Provider value={brand}>
      <div style={brandCssVars(brand)} className="flex min-h-screen flex-col">
        {children}
      </div>
    </TenantBrandContext.Provider>
  );
}
