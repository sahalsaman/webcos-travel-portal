import path from "node:path";
import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  turbopack: {
    root: path.resolve(__dirname),
  },
  images: {
    remotePatterns: [
      { protocol: "https", hostname: "res.cloudinary.com" },
      { protocol: "https", hostname: "images.unsplash.com" },
      { protocol: "https", hostname: "plus.unsplash.com" },
      { protocol: "https", hostname: "lh3.googleusercontent.com" },
      { protocol: "https", hostname: "ui-avatars.com" },
      { protocol: "https", hostname: "upload.wikimedia.org" },
      { protocol: "https", hostname: "www.savaari.com", pathname: "/blog/wp-content/uploads/**" },
      {
        protocol: "https",
        hostname: "d3gz7d9rg09miz.cloudfront.net",
        pathname: "/travel/**",
      },
      {
        protocol: "https",
        hostname: "ak-d.tripcdn.com",
        pathname: "/images/**",
      },
    ],
  },
  // Mongoose ships native/optional deps that should not be bundled for RSC.
  serverExternalPackages: ["mongoose"],
  // Storefronts such as Voibee may be independently deployed React/Angular
  // applications. They identify the tenant with x-business-slug, so allow the
  // browser to call the public storefront API without an extra proxy server.
  async headers() {
    const storefrontCors = [
      { key: "Access-Control-Allow-Origin", value: "*" },
      { key: "Access-Control-Allow-Methods", value: "GET, POST, OPTIONS" },
      { key: "Access-Control-Allow-Headers", value: "Content-Type, x-business-slug" },
    ];
    const securityHeaders = [
      { key: "X-Content-Type-Options", value: "nosniff" },
      { key: "X-Frame-Options", value: "DENY" },
      { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
      { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
      { key: "Strict-Transport-Security", value: "max-age=31536000; includeSubDomains" },
    ];
    return [
      { source: "/(.*)", headers: securityHeaders },
      { source: "/api/storefront/:path*", headers: storefrontCors },
      { source: "/api/countries/phone-codes", headers: storefrontCors },
    ];
  },
};

export default nextConfig;
