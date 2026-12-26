
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { existsSync, statSync } from "node:fs";
import { resolve } from "node:path";

/* ============================================
   FOODKINDL LANDING IMAGE VALIDATION
============================================ */

function foodkindlAssetCheck() {
  let publicDirectory;

  return {
    name: "foodkindl-asset-check",

    apply: "build",

    configResolved(config) {
      publicDirectory = config.publicDir;
    },

    buildStart() {
      const requiredImages = [
        "images/icon.webp",
        "images/og-foodkindl.jpg",
        "images/landingpage-cooktogether.webp",

        // HOW FOODKINDL WORKS - THREE IMAGES
        "images/how-discover.webp",
        "images/how-connect.webp",
        "images/how-experience-belong.webp",
      ];

      const missingImages = [];

      for (const image of requiredImages) {
        const filePath = resolve(publicDirectory, image);

        if (
          !existsSync(filePath) ||
          !statSync(filePath).isFile() ||
          statSync(filePath).size === 0
        ) {
          missingImages.push(image);
          continue;
        }

        const sizeKB = statSync(filePath).size / 1024;

        if (sizeKB > 250) {
          this.warn(
            `Large image: ${image} (${sizeKB.toFixed(1)} KB)`
          );
        }
      }

      if (missingImages.length > 0) {
        this.error(
          "Missing FoodKindl images:\n" +
          missingImages.join("\n")
        );
      }

      console.log("FoodKindl image validation passed.");
    },
  };
}

/* ============================================
   VITE CONFIGURATION
============================================ */

export default defineConfig({
  plugins: [
    react(),
    foodkindlAssetCheck(),
  ],

  optimizeDeps: {
    exclude: ["maplibre-gl"],
  },

  build: {
    outDir: "dist",
    assetsDir: "assets",
    cssCodeSplit: true,
    sourcemap: false,
    reportCompressedSize: true,
  },
});
