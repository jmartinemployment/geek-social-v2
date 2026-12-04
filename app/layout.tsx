import type { Metadata } from "next";
import localFont from "next/font/local";
import { ToastProvider } from "@/components/Toaster";
import "./globals.css";

// Served from the installed @fontsource-variable packages, not fetched from Google Fonts at build time: that request failed
// GeekSocial's first app's builds on CI intermittently. Inter carries the interface as --font-sans; JetBrains Mono carries
// times, token counts and durations as --font-mono (globals.css reads both).
const inter = localFont({
  variable: "--font-sans",
  src: "../node_modules/@fontsource-variable/inter/files/inter-latin-wght-normal.woff2",
  weight: "100 900",
  style: "normal",
});

const jetbrainsMono = localFont({
  variable: "--font-jetbrains-mono",
  src: "../node_modules/@fontsource-variable/jetbrains-mono/files/jetbrains-mono-latin-wght-normal.woff2",
  weight: "100 800",
  style: "normal",
});

// The Geek @ Your Spot style guide's two: Sora carries every heading of the site's own pages and its navbar, Figtree everything else
// there. The app's pages keep Inter.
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

export const metadata: Metadata = {
  title: { default: "Geek-Social-v2", template: "%s | Geek-Social-v2" },
  description: "Turn one source into an article, a LinkedIn post, a carousel and a video script or Shorts, checked before they reach your planner.",
  icons: {
    icon: { url: "/favicon.gif", type: "image/gif" },
    apple: "/icon.png",
  },
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${inter.variable} ${jetbrainsMono.variable} ${sora.variable} ${figtree.variable} h-full antialiased`}>
      <body className="flex min-h-full flex-col bg-background text-foreground">
        <ToastProvider>{children}</ToastProvider>
      </body>
    </html>
  );
}
