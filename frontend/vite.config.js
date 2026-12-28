
// import { defineConfig } from "vite";
// import react from "@vitejs/plugin-react";
// import { existsSync, statSync } from "node:fs";
// import { resolve } from "node:path";

// /* ============================================
//    FOODKINDL LANDING IMAGE VALIDATION
// ============================================ */

// function foodkindlAssetCheck() {
//   let publicDirectory;

//   return {
//     name: "foodkindl-asset-check",

//     apply: "build",

//     configResolved(config) {
//       publicDirectory = config.publicDir;
//     },

//     buildStart() {
//       const requiredImages = [
//         "images/icon.webp",
//         "images/og-foodkindl.jpg",
//         "images/landingpage-cooktogether.webp",

//       ];

//       const missingImages = [];

//       for (const image of requiredImages) {
//         const filePath = resolve(publicDirectory, image);

//         if (
//           !existsSync(filePath) ||
//           !statSync(filePath).isFile() ||
//           statSync(filePath).size === 0
//         ) {
//           missingImages.push(image);
//           continue;
//         }

//         const sizeKB = statSync(filePath).size / 1024;

//         if (sizeKB > 250) {
//           this.warn(
//             `Large image: ${image} (${sizeKB.toFixed(1)} KB)`
//           );
//         }
//       }

//       if (missingImages.length > 0) {
//         this.error(
//           "Missing FoodKindl images:\n" +
//           missingImages.join("\n")
//         );
//       }

//       console.log("FoodKindl image validation passed.");
//     },
//   };
// }

// /* ============================================
//    VITE CONFIGURATION
// ============================================ */

// export default defineConfig({
//   plugins: [
//     react(),
//     foodkindlAssetCheck(),
//   ],

//   optimizeDeps: {
//     exclude: ["maplibre-gl"],
//   },

//   build: {
//     outDir: "dist",
//     assetsDir: "assets",
//     cssCodeSplit: true,
//     sourcemap: false,
//     reportCompressedSize: true,
//   },
// });



import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { VitePWA } from "vite-plugin-pwa";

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
        "foodkindl-192.png",
        "foodkindl-512.png",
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

    /* ========================================
       FOODKINDL PWA CONFIGURATION
    ======================================== */

    VitePWA({
      registerType: "autoUpdate",
      injectRegister: "auto",

      /* LOCAL DEVELOPMENT */
      devOptions: {
        enabled: true,
        type: "module",
      },

      /* PWA MANIFEST */
      manifest: {
        id: "/",
        name: "FoodKindl",
        short_name: "FoodKindl",

        description:
          "Connect people through food.",

        theme_color: "#397B3C",
        background_color: "#ffffff",

        display: "standalone",
        orientation: "portrait",

        start_url: "/",
        scope: "/",

        /* APP ICONS */
        icons: [
          {
            src: "/foodkindl-192.png",
            sizes: "192x192",
            type: "image/png",
            purpose: "any",
          },
          {
            src: "/foodkindl-512.png",
            sizes: "512x512",
            type: "image/png",
            purpose: "any",
          },
        ],
      },

      /* SERVICE WORKER */
      workbox: {
        navigateFallback: "/index.html",
        cleanupOutdatedCaches: true,

        globPatterns: [
          "**/*.{js,css,html,ico,png,svg,webp,jpg,jpeg}",
        ],
      },
    }),
  ],

  /* DEPENDENCY OPTIMIZATION */
  optimizeDeps: {
    exclude: ["maplibre-gl"],
  },

  /* PRODUCTION BUILD */
  build: {
    outDir: "dist",
    assetsDir: "assets",
    cssCodeSplit: true,
    sourcemap: false,
    reportCompressedSize: true,
  },
});


