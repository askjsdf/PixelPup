// Run from web/ after npm ci.
//   npm run export:preview -- /absolute/path/PixelPup.html
// All transformations happen in memory. The exported page needs no server.
import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { extname, isAbsolute, join } from "node:path";
import { fileURLToPath } from "node:url";

const output = process.argv[2];
if (!output || !isAbsolute(output) || !/\.html$/i.test(output)) {
  throw new Error("Provide an absolute output path ending in .html");
}
const require = createRequire(import.meta.url);
const esbuild = require("esbuild");
const web = fileURLToPath(new URL("../", import.meta.url));
const source = join(web, "src");
const read = file => readFileSync(join(web, file), "utf8");
const dataURL = (file, type) =>
  "data:" + type + ";base64," + readFileSync(join(web, file)).toString("base64");

const collections = { captain: "__captain", "gallery-art": "__gallery" };
const images = {};
for (const dir of Object.keys(collections)) {
  images[dir] = {};
  for (const file of readdirSync(join(web, "public", dir)).sort()) {
    if (file.endsWith(".webp")) images[dir][file] = dataURL("public/" + dir + "/" + file, "image/webp");
  }
}

// Share a single embedded copy of each illustration between the homepage,
// the Studio's SVG fallback, canvas textures and the portrait renderer.
function inlinePaths(text) {
  const result = text
    .replace(/(href|src)=(["']\/(?:captain|gallery-art)\/[^"']+["'])/g, "$1={$2}")
    .replace(/["']\/(captain|gallery-art)\/["']\s*\+\s*([\w.]+)\s*\+\s*["']\.webp["']/g,
      (_, dir, key) => 'window.' + collections[dir] + '[' + key + ' + ".webp"]')
    .replace(/["']\/(captain|gallery-art)\/([^"']+\.webp)["']/g, (_, dir, name) => {
      if (!images[dir][name]) throw new Error("Missing illustration: " + dir + "/" + name);
      return "window." + collections[dir] + "[" + JSON.stringify(name) + "]";
    });
  if (/\/(?:captain|gallery-art)\//.test(result)) throw new Error("Unrecognized image path in source");
  return result;
}

const adapters = {
  "next/link": `
    export default function Link({ href, prefetch, scroll, ...props }) {
      const target = href.startsWith("/") ? "#" + href : href;
      return <a {...props} href={target} />;
    }
  `,
  "next/dynamic": `
    import { lazy, Suspense } from "react";
    export default function dynamic(load, { loading: Loading }) {
      const Scene = lazy(async () => {
        const module = await load();
        return { default: module.default || module };
      });
      return props => (
        <Suspense fallback={Loading ? <Loading /> : null}><Scene {...props} /></Suspense>
      );
    }
  `,
};
const previewPlugin = {
  name: "offline-preview",
  setup(build) {
    build.onResolve({ filter: /^next\/(link|dynamic)$/ }, ({ path }) =>
      ({ path, namespace: "preview" }));
    build.onLoad({ filter: /.*/, namespace: "preview" }, ({ path }) =>
      ({ contents: adapters[path], loader: "jsx", resolveDir: web }));
    build.onLoad({ filter: /\.tsx?$/ }, ({ path }) => {
      if (!path.startsWith(source + "/")) return;
      // The portable review must work with connect-src 'none', even on localhost.
      if (path.endsWith("/captainClient.ts")) {
        return { contents: "export const offline = true, guideAvailable = async () => false, sendQuestion = async () => { throw Error('offline') }", loader: "ts" };
      }
      let text = readFileSync(path, "utf8");
      if (path.endsWith("/brandData.ts")) {
        // The live sample portraits and campaign art are embedded separately.
        text = text.replace(/"\/demo\/[^"]*"/g, '""');
      }
      return { contents: inlinePaths(text), loader: extname(path).slice(1) };
    });
    build.onResolve({ filter: /^\/(captain|gallery-art)\/.*\.webp$/ }, ({ path }) =>
      ({ path: join(web, "public", path) }));
  },
};

const app = `
  import { createRoot } from "react-dom/client";
  import { flushSync } from "react-dom";
  import Home from "./src/app/page";
  import Studio from "./src/app/studio/page";
  import Gallery from "./src/app/gallery/page";
  import Styles from "./src/app/styles/page";
  import Boxes from "./src/app/boxes/page";
  import Help from "./src/app/help/page";
  import Story from "./src/app/story/page";
  import { LookPage } from "./src/components/Gallery";
  import { looks } from "./src/lib/looks";

  const root = createRoot(document.getElementById("app"));
  const pages = new Map([
    ["/", [Home, document.title]],
    ["/gallery", [Gallery, "Gallery | PixelPup"]],
    ["/styles", [Styles, "Art styles | PixelPup"]],
    ["/boxes", [Boxes, "Gift boxes | PixelPup"]],
    ["/story", [Story, "Our story | PixelPup"]],
    ["/help", [Help, "How it works | PixelPup"]],
    ["/studio", [Studio, "Box Studio | PixelPup"]],
  ]);
  for (const { id, name } of looks) {
    pages.set("/gallery/" + id, [() => <LookPage id={id} />, name + " | PixelPup Gallery"]);
  }

  // Routes live inside the fragment, e.g. #/studio/?look=onyx or #/help/#photos.
  // Keep the current component mounted when only a section anchor changes.
  let current;
  function navigate() {
    const hash = location.hash.slice(1);
    const [route, anchor] = hash.startsWith("/") ? hash.split("#") : ["/", hash];
    const path = route.split("?")[0].replace(/\\/+$/, "") || "/";
    const [Page, title] = pages.get(path) || pages.get("/");
    if (current !== route) {
      current = route;
      document.title = title;
      flushSync(() => root.render(<Page key={route} />));
    }
    const section = anchor && document.getElementById(anchor);
    if (section) section.scrollIntoView({ behavior: "instant" });
    else window.scrollTo({ top: 0, behavior: "instant" });
  }
  document.addEventListener("click", event => {
    if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey ||
        event.shiftKey || event.altKey) return;
    const link = event.target.closest("a[href]");
    if (!link || link.hasAttribute("download") || link.target) return;
    const href = link.getAttribute("href");
    if (!href.startsWith("#")) return;
    const page = location.hash.split("#")[1] || "/";
    const target = href.startsWith("#/") || !page.startsWith("/") || page === "/"
      ? href : "#" + page + href;
    // Repeated clicks on a compound anchor don't fire another hashchange.
    if (target === location.hash || target !== href) {
      event.preventDefault();
      if (target === location.hash) navigate();
      else location.hash = target;
    }
  });
  window.addEventListener("hashchange", navigate);
  navigate();
`;
const bundle = await esbuild.build({
  absWorkingDir: web,
  stdin: { contents: app, resolveDir: web, loader: "jsx" },
  outfile: "preview.js",
  write: false,
  format: "iife",
  target: "es2020",
  tsconfig: join(web, "tsconfig.json"),
  jsx: "automatic",
  loader: { ".module.css": "local-css", ".webp": "dataurl" },
  bundle: true,
  minify: true,
  legalComments: "inline",
  define: { "process.env.NODE_ENV": '"production"' },
  plugins: [previewPlugin],
});
const compiled = suffix => bundle.outputFiles.find(file => file.path.endsWith(suffix)).text;
const js = compiled(".js");
const css = compiled(".css");
const globals = await require("postcss")([
  require("@tailwindcss/postcss")({ base: source, optimize: true }),
]).process(read("src/app/globals.css"), { from: join(source, "app/globals.css") });

const fonts = [
  ["display", "Space Grotesk", "spacegrotesk", "500 700"],
  ["sans", "Plus Jakarta Sans", "plusjakartasans", "400 800"],
  ["mono", "DM Mono", "dmmono", "400"],
  ["mono", "DM Mono", "dmmono-medium", "500"],
  ["poster", "Anton", "anton", "400"],
  ["hand", "Caveat", "caveat", "700"],
];
const faces = fonts.map(([, family, file, weight]) => {
  const url = dataURL("public/fonts/" + file + ".woff2", "font/woff2");
  return `@font-face{font-family:"${family}";font-weight:${weight};src:url("${url}") format("woff2");font-display:swap}`;
}).join("\n");
const variables = [...new Set(fonts.map(([key, family]) => `--font-${key}:"${family}";`))].join("");
const licenses = readdirSync(join(web, "public/fonts")).filter(name => name.endsWith(".txt"))
  .map(name => read("public/fonts/" + name)).join("\n");
const styles = [globals.css, faces, ":root{" + variables + "}", css].join("\n");
if (/@import\s|url\(\s*["']?(?:https?:|\/)/i.test(styles) || js.includes("/demo/")) {
  throw new Error("Preview contains an unresolved external resource");
}

const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; font-src data:; img-src data: blob:; connect-src 'none'; base-uri 'none'; form-action 'none'">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Custom gift boxes starring your dog · PixelPup</title>
<link rel="icon" href="${dataURL("src/app/icon.svg", "image/svg+xml")}">
<style>${styles}</style>
</head>
<body class="min-h-screen antialiased">
<div id="app"></div>
<script>window.__captain=${JSON.stringify(images.captain)};</script>
<script>window.__gallery=${JSON.stringify(images["gallery-art"])};</script>
<script>${js.replace(/<\/script/gi, "<\\/script")}</script>
<!-- Font licenses
${licenses}
-->
</body>
</html>`;
writeFileSync(output, html);
console.log("Wrote", output, "(" + (Buffer.byteLength(html) / 1048576).toFixed(2) + " MiB)");
