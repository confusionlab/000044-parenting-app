import type { Metadata } from "next";
import { Atkinson_Hyperlegible_Next, Baloo_2 } from "next/font/google";

import "@repo/design-tokens/web.css";
import "./globals.css";

const bodyFont = Atkinson_Hyperlegible_Next({
  subsets: ["latin"],
  variable: "--font-body",
});

const displayFont = Baloo_2({
  subsets: ["latin"],
  variable: "--font-display",
});

export const metadata: Metadata = {
  title: "Parent Dashboard",
  description: "Family rewards and world progression.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className={`${bodyFont.variable} ${displayFont.variable}`}>{children}</body>
    </html>
  );
}
