import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";
import { VitePWA } from "vite-plugin-pwa";

const pwa = VitePWA({
  registerType: "autoUpdate",
  injectRegister: false, // src/app/updates.ts registra e decide quando recarregar
  manifest: {
    id: "/",
    name: "Tira Time",
    short_name: "Tira Time",
    description: "Sorteio de times equilibrados para a pelada",
    lang: "pt-BR",
    start_url: "/",
    scope: "/",
    display: "standalone",
    orientation: "portrait",
    // O manifest aceita uma cor só. O tema escuro vem das meta tags do index.html.
    theme_color: "#f3f4f2",
    background_color: "#f3f4f2",
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
      { src: "/icons/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  },
  workbox: {
    // Sem isto, a versão nova só assume quando todas as janelas do app são fechadas.
    skipWaiting: true,
    clientsClaim: true,
    // Só arquivos do app. Sem runtimeCaching, nenhuma resposta da API é guardada.
    globPatterns: ["**/*.{html,js,css,svg}", "assets/*-latin-*.woff2"],
    navigateFallback: "/index.html",
    // /api inclui a volta do login do Google. /j é a página pública. Ambos vão sempre à rede.
    navigateFallbackDenylist: [/^\/api(\/|$)/, /^\/j\//, /^\/_vercel\//],
  },
});

export default defineConfig({
  plugins: [react(), pwa],
  server: { port: Number(process.env.PORT ?? 5173), strictPort: true, proxy: { "/api": process.env.API_URL ?? "http://localhost:3000" } },
});
