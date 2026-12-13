/**
 * HTML copies: one self-contained file (viewer + canvas) that opens without Glance running.
 * ~/.glance stays the master; copies are rewritten on every save.
 */
import { existsSync } from "node:fs";
import { mkdir, readFile, stat, writeFile } from "node:fs/promises";
import { dirname, isAbsolute, join } from "node:path";
import { fileURLToPath } from "node:url";
import { saveCanvas } from "../core/store.js";
import type { Canvas } from "../core/types.js";

const viewerDist = join(dirname(fileURLToPath(import.meta.url)), "../../viewer/dist");
const MARK = '<meta name="generator" content="glance" />';

const escapeHtml = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;");

async function renderHtml(c: Canvas): Promise<string> {
  const asset = (path: string) => readFile(join(viewerDist, path), "utf8");
  const page = await asset("index.html");
  const js = page.match(/<script type="module"[^>]*src="\/([^"]+)"><\/script>/);
  const css = page.match(/<link rel="stylesheet"[^>]*href="\/([^"]+)">/);
  if (!js || !css) throw new Error("Viewer build not recognised. Run npm run build.");
  // exports and source stay out: a copy may be shared, and they hold local paths and raw input.
  const { exports: _e, source: _s, ...shared } = c;
  const data = JSON.stringify(shared).replace(/</g, "\\u003c"); // so text can't close the script tag
  const code = (await asset(js[1])).replace(/<\/script/gi, "<\\/script").replace(/<!--/g, "<\\!--");
  const style = await asset(css[1]);
  // Function replacements: the bundle contains "$&" and friends.
  return page
    .replace(/<title>.*<\/title>/, () => `${MARK}\n    <title>${escapeHtml(c.title)}</title>`)
    .replace(css[0], () => `<style>${style}</style>`)
    .replace(js[0], () => `<script>window.__GLANCE__=${data}</script>\n<script type="module">${code}</script>`);
}

/** Save the canvas, then refresh its HTML copies. A copy that fails never fails the save. */
export async function save(c: Canvas) {
  await saveCanvas(c);
  for (const file of c.exports ?? []) {
    if (!existsSync(dirname(file))) continue; // folder moved or deleted: don't bring it back
    try {
      await writeFile(file, await renderHtml(c));
    } catch (e) {
      console.error(`[glance] could not update ${file}: ${(e as Error).message}`);
    }
  }
}

/** Write <folder>/glance/<id>.html and keep it up to date from now on. Returns the file path. */
export async function saveCopy(c: Canvas, folder: string): Promise<string> {
  if (!isAbsolute(folder)) throw new Error(`folder must be an absolute path, got "${folder}"`);
  if (!(await stat(folder).catch(() => null))?.isDirectory()) throw new Error(`No folder "${folder}"`);
  const file = join(folder, "glance", `${c.id}.html`);
  if (existsSync(file) && !(await readFile(file, "utf8")).includes(MARK))
    throw new Error(`${file} exists and was not made by Glance`);
  const html = await renderHtml(c);
  await mkdir(dirname(file), { recursive: true });
  await writeFile(file, html);
  if (!c.exports?.includes(file)) c.exports = [...(c.exports ?? []), file];
  await saveCanvas(c);
  return file;
}
