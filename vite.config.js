import { cpSync, existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { defineConfig } from "vite";

const root = process.cwd();
const basePath = process.env.VITE_BASE_PATH || "/";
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

function rewriteBasePaths() {
  return {
    name: "rewrite-base-paths",
    apply: "build",
    transformIndexHtml(html) {
      if (basePath === "/") return html;
      return html
        .replace(new RegExp(`(href|src)="/(?!/|${basePath.slice(1)})`, "g"), `$1="${basePath}`)
        .replace(/location\.replace\("\/(?!\/)/g, `location.replace("${basePath}`);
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
      if (basePath !== "/") {
        const routes = [
          "support",
          "privacy-policy",
          "technical-limits",
          "role-porting",
          "wiki",
          "admin",
          "login",
        ];
        const rewrite = (directory) => {
          for (const entry of readdirSync(directory, { withFileTypes: true })) {
            const path = resolve(directory, entry.name);
            if (entry.isDirectory()) rewrite(path);
            else if (entry.name.endsWith(".js")) {
              let code = readFileSync(path, "utf8");
              for (const route of routes) {
                code = code.replaceAll(`"/${route}`, `"${basePath}${route}`);
              }
              writeFileSync(path, code);
            }
          }
        };
        rewrite(resolve(root, "dist", "js"));
        rewrite(resolve(root, "dist", "assets"));
      }
    },
  };
}

export default defineConfig({
  appType: "mpa",
  publicDir: false,
  base: basePath,
  plugins: [cleanUrls(), rewriteBasePaths(), copyStaticDirectories()],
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
