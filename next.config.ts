import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  poweredByHeader: false,
  output: "standalone",
  images: {
    formats: ["image/avif", "image/webp"],
    remotePatterns: process.env.MEDIA_PUBLIC_HOST ? [{ protocol: "https", hostname: process.env.MEDIA_PUBLIC_HOST }] : [],
  },
  serverExternalPackages: ["@prisma/client", "nodemailer"],
  // Panelden telefon fotoğrafı gibi büyük görseller yüklenebilsin (dosya başına 8 MB sınırı storage.ts'te)
  experimental: {
    serverActions: { bodySizeLimit: "40mb" },
    proxyClientMaxBodySize: "40mb",
  },
};

export default nextConfig;
