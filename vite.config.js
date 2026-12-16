import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

function offlineShell() {
  let output;
  return {
    name: "pumpi-offline-shell",
    apply: "build",
    configResolved(config) {
      output = resolve(config.root, config.build.outDir);
    },
    writeBundle(_options, bundle) {
      const files = [
        ...Object.keys(bundle),
        "manifest.json",
        "apple-touch-icon.png",
      ];
      const worker = readFileSync(resolve(output, "sw.js"), "utf8");
      const hash = createHash("sha256").update(worker);
      for (const file of files)
        hash.update(readFileSync(resolve(output, file)));
      const build = { revision: hash.digest("hex").slice(0, 16), files };
      writeFileSync(
        resolve(output, "sw.js"),
        `self.PUMPI_BUILD = ${JSON.stringify(build)};\n${worker}`,
      );
    },
  };
}

export default defineConfig({
  plugins: [
    react(),
    {
      name: "pumpi-ocr-portuguese",
      buildStart() {
        this.emitFile({
          type: "asset",
          fileName: "ocr/por.traineddata.gz",
          source: readFileSync(
            "node_modules/@tesseract.js-data/por/4.0.0_best_int/por.traineddata.gz",
          ),
        });
      },
      configureServer(server) {
        server.middlewares.use("/ocr/por.traineddata.gz", (_, res) =>
          res.end(
            readFileSync(
              "node_modules/@tesseract.js-data/por/4.0.0_best_int/por.traineddata.gz",
            ),
          ),
        );
      },
    },
    offlineShell(),
  ],
  build: {
    rollupOptions: {
      input: ["index.html", "confirmed.html", "privacy.html", "support.html"],
    },
  },
});
