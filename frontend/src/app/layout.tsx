import type { Metadata, Viewport } from "next";
import { connection } from "next/server";
import type { ReactNode } from "react";
import localFont from "next/font/local";
import { MotionProvider } from "@/components/ui/motion-primitives";
import { ServiceWorkerRegistration } from "@/components/layout/service-worker-registration";
import { AppSessionProvider } from "@/components/features/app-session";
import { apiRootUrl } from "@/lib/api";
import "./globals.css";

const plusJakarta = localFont({
  src: "./fonts/plus-jakarta-sans.woff2",
  weight: "200 800",
  variable: "--font-plus-jakarta",
  display: "swap",
});

const jetbrainsMono = localFont({
  src: "./fonts/jetbrains-mono.woff2",
  weight: "100 800",
  variable: "--font-jetbrains-mono",
  display: "swap",
});

export const metadata: Metadata = {
  metadataBase: process.env.NEXT_PUBLIC_SITE_URL ? new URL(process.env.NEXT_PUBLIC_SITE_URL) : undefined,
  manifest: "/manifest.webmanifest",
  icons: { icon: "/icons/unplan-192.png", apple: "/icons/unplan-192.png" },
  title: "Unplan - Local experiences and real-world plans",
  description:
    "Discover local experiences, meet like-minded people nearby, and make real-world plans worth remembering.",
};

export const viewport: Viewport = {
  viewportFit: "cover",
  interactiveWidget: "resizes-content",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#faf9f7" },
    { media: "(prefers-color-scheme: dark)", color: "#0d0f13" },
  ],
};

export default async function RootLayout({ children }: { children: ReactNode }) {
  await connection();
  return (
    <html lang="en" className={`${plusJakarta.variable} ${jetbrainsMono.variable}`} suppressHydrationWarning>
      <body>
        <link rel="preconnect" href={apiRootUrl} crossOrigin="anonymous" />
        <ServiceWorkerRegistration />
        <MotionProvider>
          <AppSessionProvider>{children}</AppSessionProvider>
        </MotionProvider>
      </body>
    </html>
  );
}
