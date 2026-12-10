/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  images: {
    domains: ["images.unsplash.com"],
  },
  experimental: {
    optimizePackageImports: ["lucide-react", "framer-motion"],
    serverComponentsExternalPackages: [
      "@whiskeysockets/baileys",
      "pino",
      "qrcode",
    ],
  },
};

export default nextConfig;
