// Corre después de `vite build`: escribe dist/<ruta>/index.html con el contenido ya renderizado (ver src/prerender.tsx).
// Vercel sirve el archivo estático antes de aplicar el rewrite de la SPA.
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { createServer } from "vite";

const vite = await createServer({ mode: "production", appType: "custom", server: { middlewareMode: true, hmr: false } });
try {
  const { prerenderedPages } = await vite.ssrLoadModule("/src/prerender.tsx");
  const template = await readFile("dist/index.html", "utf8");
  const ROOT = '<div id="root"></div>';
  if (!template.includes(ROOT)) throw new Error(`prerender: dist/index.html no contiene ${ROOT}`);

  for (const { path, title, html } of prerenderedPages()) {
    const page = template
      .replace(ROOT, () => `<div id="root">${html}</div>`)
      .replace(/<title>[^<]*<\/title>/, () => `<title>${title}</title>`)
      .replace('href="https://acrossoftware.com/"', () => `href="https://www.acrossoftware.com${path}"`);
    await mkdir(`dist${path}`, { recursive: true });
    await writeFile(`dist${path}/index.html`, page);
    console.log(`prerender: dist${path}/index.html`);
  }
} finally {
  await vite.close();
}
