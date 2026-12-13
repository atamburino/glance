/** File-backed canvas storage. One JSON file per canvas in GLANCE_DIR (default ~/.glance). */
import { mkdir, readdir, readFile, rm, writeFile, rename } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import type { Canvas } from "./types.js";

export const canvasDir = () => process.env.GLANCE_DIR ?? join(homedir(), ".glance");

export const slugify = (s: string) =>
  s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60) || "canvas";

const fileFor = (id: string) => join(canvasDir(), `${slugify(id)}.json`);

export async function listCanvases(): Promise<Pick<Canvas, "id" | "title" | "kind" | "updatedAt">[]> {
  await mkdir(canvasDir(), { recursive: true });
  const files = (await readdir(canvasDir())).filter((f) => f.endsWith(".json"));
  const all = await Promise.all(
    files.map(async (f) => {
      try {
        const c = JSON.parse(await readFile(join(canvasDir(), f), "utf8")) as Canvas;
        return { id: c.id, title: c.title, kind: c.kind, updatedAt: c.updatedAt };
      } catch {
        return null;
      }
    })
  );
  return all.filter((x) => x !== null).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

export async function getCanvas(id: string): Promise<Canvas | null> {
  try {
    return JSON.parse(await readFile(fileFor(id), "utf8"));
  } catch {
    return null;
  }
}

export async function saveCanvas(c: Canvas): Promise<Canvas> {
  await mkdir(canvasDir(), { recursive: true });
  c.updatedAt = new Date().toISOString();
  const tmp = fileFor(c.id) + ".tmp";
  await writeFile(tmp, JSON.stringify(c, null, 2));
  await rename(tmp, fileFor(c.id)); // atomic-ish so the viewer never reads half a file
  return c;
}

export async function deleteCanvas(id: string) {
  await rm(fileFor(id), { force: true });
}

export async function uniqueId(title: string): Promise<string> {
  const base = slugify(title);
  let id = base;
  for (let i = 2; await getCanvas(id); i++) id = `${base}-${i}`;
  return id;
}
