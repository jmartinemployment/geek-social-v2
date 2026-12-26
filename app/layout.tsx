import type { Metadata } from "next";
import localFont from "next/font/local";
import { Suspense } from "react";
import { BrandThemeProvider } from "@/components/BrandThemeProvider";
import { DynamicBrandHydrator } from "@/components/DynamicBrandHydrator";
import { ToastProvider } from "@/components/Toaster";
import { getTenantBrand } from "@/lib/tenant/brand-config";
import "./globals.css";

// Served from the installed @fontsource-variable packages, not fetched from Google Fonts at build time: that request failed
// GeekSocial's first app's builds on CI intermittently. JetBrains Mono carries times, token counts and durations as --font-mono
// (globals.css reads it).
const jetbrainsMono = localFont({
  variable: "--font-jetbrains-mono",
  src: "../node_modules/@fontsource-variable/jetbrains-mono/files/jetbrains-mono-latin-wght-normal.woff2",
  weight: "100 800",
  style: "normal",
});

// The Geek @ Your Spot style guide's two, on every page, the app's as well as the site's (Geek-Social-v1's look; plans/screens.md
// Stage 1 item 6): Sora carries every heading as --font-heading, Figtree everything else as --font-sans.
const sora = localFont({
  variable: "--font-sora",
  src: "../node_modules/@fontsource-variable/sora/files/sora-latin-wght-normal.woff2",
  weight: "100 800",
  style: "normal",
});

const figtree = localFont({
  variable: "--font-figtree",
  src: "../node_modules/@fontsource-variable/figtree/files/figtree-latin-wght-normal.woff2",
  weight: "300 900",
  style: "normal",
});

const defaultBrand = getTenantBrand();

export const metadata: Metadata = {
  title: { default: defaultBrand.appName, template: `%s | ${defaultBrand.appName}` },
  description: defaultBrand.tagline,
  icons: {
    icon: { url: defaultBrand.faviconUrl ?? "/favicon.gif", type: defaultBrand.faviconUrl ? undefined : "image/gif" },
    apple: "/icon.png",
  },
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  const brand = getTenantBrand();
  return (
    <html lang="en" className={`${jetbrainsMono.variable} ${sora.variable} ${figtree.variable} h-full antialiased`}>
      <body className="flex min-h-full flex-col bg-background text-foreground">
        <BrandThemeProvider brand={brand}>
          <Suspense fallback={null}>
            <DynamicBrandHydrator />
          </Suspense>
          <ToastProvider>{children}</ToastProvider>
        </BrandThemeProvider>
      </body>
    </html>
  );
}
