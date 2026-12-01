import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import { TimeZoneCookie } from "@/components/time-zone-cookie";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: {
    default: "ClearPath Financial · Marketing Compliance",
    template: "%s · ClearPath Financial",
  },
  description:
    "ClearPath Financial's portal for submitting marketing materials for compliance review.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="flex min-h-full flex-col bg-canvas font-sans text-zinc-900">
        {children}
        <TimeZoneCookie />
      </body>
    </html>
  );
}
