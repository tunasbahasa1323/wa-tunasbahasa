import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "WA CRM | Tunas Bahasa",
  description: "Workspace customer conversation Tunas Bahasa",
  manifest: "/manifest.webmanifest",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="id"><body>{children}</body></html>;
}
