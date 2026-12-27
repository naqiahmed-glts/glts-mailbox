import type { NextConfig } from "next";
import { getStorageConfig } from "./lib/storage-config";

// Fail the build, not the first email, when file storage is missing or half set up.
getStorageConfig();

// Browser-enforced protections sent with every response. A full script/style
// Content-Security-Policy is deliberately left out: received emails embed images
// and styles from anywhere, and a strict policy would break how they display.
const securityHeaders = [
  // Never render this app inside a frame on another site (stops clickjacking).
  { key: "Content-Security-Policy", value: "frame-ancestors 'none'" },
  { key: "X-Frame-Options", value: "DENY" },
  // Don't let the browser guess file types (e.g. run a text file as a script).
  { key: "X-Content-Type-Options", value: "nosniff" },
  // Links in emails reveal only "mail.glts.com.pk" to the site they open, not the full URL.
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  // The app uses none of these, so nothing can ever ask for them.
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=(), usb=()" },
];

const nextConfig: NextConfig = {
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders }];
  },
};

export default nextConfig;
