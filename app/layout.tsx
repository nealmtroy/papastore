import type { Metadata } from "next";
import type { ReactNode } from "react";
import "./globals.css";

export const metadata: Metadata = {
  title: "PapaStore Studio",
  description: "Dashboard pribadi PapaStore",
  robots: { index: false, follow: false },
  icons: { icon: "/papastore-icon.png" },
};

export const viewport = { themeColor: "#101113" };

export default function RootLayout({ children }: { children: ReactNode }) {
  return <html lang="id"><body>{children}</body></html>;
}
