import type { Metadata } from "next";
import "./globals.css";
import site from "../site.json";

// The public address, without a trailing slash (next.config.mjs).
const siteUrl = process.env.SITE_URL ?? "http://localhost:3000";

// Title, description, canonical URL and link-preview tags for every page, from
// site.json and the public address. A page can export its own `metadata`.
export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title: site.name,
  description: site.description,
  alternates: { canonical: "./" },
  openGraph: { type: "website", siteName: site.name, url: "./" },
  twitter: { card: "summary" },
};

// schema.org data for the site.
const jsonLd = JSON.stringify({
  "@context": "https://schema.org",
  "@type": "WebSite",
  name: site.name,
  description: site.description,
  url: `${siteUrl}/`,
}).replace(/</g, "\\u003c");

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <head>
        {/* The only HTML here is the JSON above, with "<" escaped. */}
        {/* eslint-disable-next-line @eslint-react/dom-no-dangerously-set-innerhtml */}
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd }} />
      </head>
      <body>{children}</body>
    </html>
  );
}
