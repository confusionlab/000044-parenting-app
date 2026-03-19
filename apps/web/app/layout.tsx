import type { Metadata } from "next";
import localFont from "next/font/local";

import "@repo/design-tokens/web.css";
import "./globals.css";

const appFont = localFont({
  src: [
    {
      path: "./fonts/Nunito-Regular.ttf",
      weight: "400",
      style: "normal",
    },
    {
      path: "./fonts/Nunito-ExtraBold.ttf",
      weight: "800",
      style: "normal",
    },
  ],
  display: "swap",
});

export const metadata: Metadata = {
  title: "Parent Dashboard",
  description: "Family rewards and world progression.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className={appFont.className}>{children}</body>
    </html>
  );
}
