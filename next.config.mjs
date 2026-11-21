/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  images: {
    domains: ["images.unsplash.com"],
  },
  experimental: {
    serverComponentsExternalPackages: [
      "@whiskeysockets/baileys",
      "pino",
      "qrcode",
    ],
  },
};

export default nextConfig;
