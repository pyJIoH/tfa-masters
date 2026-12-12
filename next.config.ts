import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Демо-режим (npm run demo) собирается в отдельную папку, чтобы работать одновременно с основным сайтом.
  distDir: process.env.TFA_DEMO ? ".next-demo" : ".next",
  cacheComponents: true,
  // Миграции базы читаются с диска при запуске — на хостинге (Vercel) их нужно явно положить в сборку.
  outputFileTracingIncludes: {
    "/*": ["./drizzle/**/*"],
  },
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
