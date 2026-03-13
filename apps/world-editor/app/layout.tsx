import type { Metadata } from "next";
import { Inter } from "next/font/google";

import "@repo/design-tokens/web.css";
import "./globals.css";

const bodyFont = Inter({
  subsets: ["latin"],
  variable: "--font-body",
});

export const metadata: Metadata = {
  title: "World Editor",
  description: "Internal editor for maps, worlds, prefabs, and script packs.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className={bodyFont.variable}>{children}</body>
    </html>
  );
}
