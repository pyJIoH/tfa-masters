import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Демо-режим (npm run demo) собирается в отдельную папку, чтобы работать одновременно с основным сайтом.
  distDir: process.env.TFA_DEMO ? ".next-demo" : ".next",
  cacheComponents: true,
  partialPrefetching: true,
  // Чтобы в режиме разработки сайт открывался с телефона по адресу в локальной сети.
  allowedDevOrigins: ["192.168.*.*", "10.*.*.*", "172.*.*.*", "*.local"],
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
