import { cpSync, existsSync, readdirSync } from "node:fs";
import { resolve } from "node:path";
import { defineConfig } from "vite";

const root = process.cwd();
const htmlInputs = Object.fromEntries(
  readdirSync(root)
    .filter((file) => file.endsWith(".html"))
    .map((file) => [file.slice(0, -5), resolve(root, file)]),
);

function cleanUrls() {
  const rewrite = (req, _res, next) => {
    const url = new URL(req.url ?? "/", "http://localhost");
    if (!url.pathname.includes(".") && url.pathname !== "/") {
      const htmlPath = `${url.pathname}.html`;
      if (existsSync(resolve(root, `.${htmlPath}`))) {
        req.url = `${htmlPath}${url.search}`;
      }
    }
    next();
  };

  return {
    name: "clean-urls",
    configureServer(server) {
      server.middlewares.use(rewrite);
    },
    configurePreviewServer(server) {
      server.middlewares.use(rewrite);
    },
  };
}

function copyStaticDirectories() {
  return {
    name: "copy-static-directories",
    apply: "build",
    closeBundle() {
      for (const directory of ["assets", "css", "js"]) {
        cpSync(resolve(root, directory), resolve(root, "dist", directory), {
          recursive: true,
        });
      }
    },
  };
}

export default defineConfig({
  appType: "mpa",
  publicDir: false,
  plugins: [cleanUrls(), copyStaticDirectories()],
  server: {
    host: "127.0.0.1",
    port: 5173,
  },
  preview: {
    host: "127.0.0.1",
    port: 4173,
  },
  build: {
    outDir: "dist",
    emptyOutDir: true,
    rollupOptions: {
      input: htmlInputs,
      external: [/^https:\/\//],
    },
  },
});
