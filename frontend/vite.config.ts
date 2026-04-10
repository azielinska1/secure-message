import { defineConfig } from "vite";
import { fileURLToPath, URL } from "node:url";
import react from "@vitejs/plugin-react";

const libsodiumWrappersCjs = fileURLToPath(
  new URL("./node_modules/libsodium-wrappers-sumo/dist/modules-sumo/libsodium-wrappers.js", import.meta.url)
);
const libsodiumCjs = fileURLToPath(new URL("./node_modules/libsodium-sumo/dist/modules-sumo/libsodium-sumo.js", import.meta.url));

export default defineConfig({
  plugins: [react()],
  optimizeDeps: {
    include: ["libsodium-wrappers-sumo", "libsodium-sumo"]
  },
  build: {
    commonjsOptions: {
      transformMixedEsModules: true
    }
  },
  resolve: {
    alias: {
      "libsodium-wrappers-sumo": libsodiumWrappersCjs,
      "libsodium-sumo": libsodiumCjs
    }
  },
  server: {
    port: 5173,
    https: false
  }
});
