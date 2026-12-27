import type { Metadata, Viewport } from "next";
import { Geist_Mono, Inter } from "next/font/google";
import "./globals.css";

const inter = Inter({
  variable: "--font-inter",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: {
    default: "GeekBridge Mail",
    template: "%s · GeekBridge Mail",
  },
  description: "GeekBridge team mailbox",
  // Absolute base for the link-preview image URLs (app/opengraph-image.png).
  metadataBase: new URL(
    process.env.VERCEL_PROJECT_PRODUCTION_URL
      ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`
      : "http://localhost:3000",
  ),
  openGraph: {
    type: "website",
    siteName: "GeekBridge Mail",
    title: "GeekBridge Mail",
    description: "GeekBridge team mailbox",
  },
  twitter: {
    card: "summary_large_image",
    title: "GeekBridge Mail",
    description: "GeekBridge team mailbox",
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className={`${inter.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col">{children}</body>
    </html>
  );
}
