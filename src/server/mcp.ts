import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { readFile } from "node:fs/promises";
import { z } from "zod";
import {
  explainNode, importOpenApi, loadSpec, parsePlanText, parseSchemaText, parseSql,
  type Canvas, type CanvasEdge, type CanvasKind, type ParseResult,
} from "../core/index.js";
import { deleteCanvas, getCanvas, listCanvases, uniqueId } from "../core/store.js";
import { save, saveCopy } from "./export.js";
import { viewerUrl } from "./http.js";

const text = (s: string) => ({ content: [{ type: "text" as const, text: s }] });
const fail = (s: string) => ({ content: [{ type: "text" as const, text: s }], isError: true });

/** Replace a canvas's graph, keeping saved positions for nodes that still exist. */
function applyParse(c: Canvas, r: ParseResult): Canvas {
  const oldPos = new Map(c.nodes.map((n) => [n.id, n.position]));
  c.nodes = r.nodes.map((n) => ({ ...n, position: oldPos.get(n.id) }));
  c.edges = r.edges;
  return c;
}

function summarize(c: Canvas): string {
  const nodes = c.nodes
    .map((n) => {
      const rows = n.rows?.map((r) => `${r.name}${r.pk ? "*" : ""}${r.type ? `:${r.type}` : ""}`).join(", ");
      return `- ${n.id}${rows ? ` (${rows})` : ""}${n.note ? ` — ${n.note}` : ""}`;
    })
    .join("\n");
  const edges = c.edges
    .map((e) => `- ${e.from}${e.fromRow ? `.${e.fromRow}` : ""} -[${e.kind}${e.label ? `: ${e.label}` : ""}]-> ${e.to}${e.toRow ? `.${e.toRow}` : ""}`)
    .join("\n");
  return `${c.title} (${c.kind}, id: ${c.id})\nNodes:\n${nodes || "(none)"}\nEdges:\n${edges || "(none)"}`;
}

async function newCanvas(title: string, kind: CanvasKind, r: ParseResult, source?: string, direction: "h" | "v" = "h") {
  const c: Canvas = { id: await uniqueId(title), title, kind, direction, nodes: [], edges: [], source, updatedAt: "" };
  await save(applyParse(c, r));
  return c;
}

const created = (c: Canvas, warnings: string[]) =>
  text(
    [`Saved "${c.title}" (id: ${c.id}) with ${c.nodes.length} nodes and ${c.edges.length} edges.`,
     `View: ${viewerUrl(c.id)}`,
     warnings.length ? `Warnings:\n- ${warnings.join("\n- ")}` : ""].filter(Boolean).join("\n")
  );

const FORMAT_HELP = `Text format.
Schema: table name on its own line, columns indented: "id pk int", "course_id fk > Course.id", "# note". CREATE TABLE SQL also accepted.
Plan: one idea per line, indent to nest, "A -> B: label" for extra arrows, "# note" under a line.`;

// Sent to every session that connects: this is how other agents learn when and how to draw.
const INSTRUCTIONS = `Glance draws canvases the user studies in a browser. The user learns best from visuals and short text.
- When explaining a schema, API, process or plan, draw a canvas instead of writing a long answer.
- Keep a hand-built canvas to about 5-9 boxes. Split big topics into several.
- Use short labels and one-line notes in plain words.
- Check list_canvases first: update a canvas on the same topic instead of making a copy.
- After creating a canvas, call save_copy with the folder you're working in, so the user keeps a copy there.
- Always give the user the viewer link and the copy's path.`;

export function buildMcpServer() {
  const server = new McpServer({ name: "glance", version: "0.1.0" }, { instructions: INSTRUCTIONS });

  server.registerTool("list_canvases", {
    title: "List canvases",
    description: "List saved canvases, newest first.",
    inputSchema: {},
  }, async () => {
    const all = await listCanvases();
    return text(all.length ? all.map((c) => `- ${c.id}: ${c.title} (${c.kind})`).join("\n") : "No canvases yet.");
  });

  server.registerTool("get_canvas", {
    title: "Get canvas",
    description: "Read a canvas. format 'summary' (default) is compact text; 'json' is the full stored document.",
    inputSchema: { id: z.string(), format: z.enum(["summary", "json"]).optional() },
  }, async ({ id, format }) => {
    const c = await getCanvas(id);
    if (!c) return fail(`No canvas "${id}".`);
    return text(format === "json" ? JSON.stringify(c, null, 2) : summarize(c));
  });

  server.registerTool("create_canvas", {
    title: "Create canvas",
    description: `Create a canvas, optionally from the text format (the cheapest way to build a whole diagram in one call). ${FORMAT_HELP}`,
    inputSchema: {
      title: z.string(),
      kind: z.enum(["schema", "plan"]),
      text: z.string().optional().describe("Whole diagram in the text format"),
      direction: z.enum(["h", "v"]).optional().describe("h = left to right (default), v = top to bottom"),
    },
  }, async ({ title, kind, text: src, direction }) => {
    const r = src ? (kind === "schema" ? parseSchemaText(src) : parsePlanText(src)) : { nodes: [], edges: [], warnings: [] };
    const c = await newCanvas(title, kind, r, src, direction);
    return created(c, r.warnings);
  });

  server.registerTool("set_canvas_text", {
    title: "Replace canvas from text",
    description: `Rebuild a canvas from the text format. Keeps positions of nodes that still exist. ${FORMAT_HELP}`,
    inputSchema: { id: z.string(), text: z.string() },
  }, async ({ id, text: src }) => {
    const c = await getCanvas(id);
    if (!c) return fail(`No canvas "${id}".`);
    const r = c.kind === "schema" ? parseSchemaText(src) : parsePlanText(src);
    c.source = src;
    await save(applyParse(c, r));
    return created(c, r.warnings);
  });

  const rowSchema = z.object({
    name: z.string(), type: z.string().optional(), pk: z.boolean().optional(), required: z.boolean().optional(),
    fk: z.object({ table: z.string(), column: z.string().optional() }).optional(),
  });

  server.registerTool("upsert_nodes", {
    title: "Add or update nodes",
    description: "Add nodes, or update ones with the same id. For schema canvases pass rows (columns). Foreign keys in rows become edges automatically.",
    inputSchema: {
      id: z.string(),
      nodes: z.array(z.object({
        id: z.string(), label: z.string().optional(), note: z.string().optional(),
        rows: z.array(rowSchema).optional(), parent: z.string().optional(),
      })),
    },
  }, async ({ id, nodes }) => {
    const c = await getCanvas(id);
    if (!c) return fail(`No canvas "${id}".`);
    for (const n of nodes) {
      const i = c.nodes.findIndex((x) => x.id === n.id);
      const next = { ...(i >= 0 ? c.nodes[i] : {}), ...n, label: n.label ?? n.id };
      if (i >= 0) c.nodes[i] = next; else c.nodes.push(next);
      if (n.parent && !c.edges.some((e) => e.from === n.parent && e.to === n.id))
        c.edges.push({ id: `${n.parent}=>${n.id}`, from: n.parent, to: n.id, kind: "flow" });
    }
    if (c.kind === "schema") {
      const { linkForeignKeys } = await import("../core/text.js");
      const manual = c.edges.filter((e) => !e.toRow || e.kind !== "one-many");
      const r = linkForeignKeys(c.nodes);
      c.edges = [...manual, ...r.edges];
    }
    await save(c);
    return text(`Saved. ${c.nodes.length} nodes, ${c.edges.length} edges.\n${viewerUrl(c.id)}`);
  });

  server.registerTool("add_edges", {
    title: "Add edges",
    description: "Connect nodes. kind: one-many (from = the 'one' side), one-one, extends (from = parent), flow (plans).",
    inputSchema: {
      id: z.string(),
      edges: z.array(z.object({
        from: z.string(), to: z.string(), kind: z.enum(["one-many", "one-one", "extends", "flow"]).optional(),
        label: z.string().optional(), fromRow: z.string().optional(), toRow: z.string().optional(),
      })),
    },
  }, async ({ id, edges }) => {
    const c = await getCanvas(id);
    if (!c) return fail(`No canvas "${id}".`);
    const ids = new Set(c.nodes.map((n) => n.id));
    const missing = edges.flatMap((e) => [e.from, e.to]).filter((x) => !ids.has(x));
    if (missing.length) return fail(`Unknown node(s): ${[...new Set(missing)].join(", ")}`);
    for (const e of edges) {
      const kind = e.kind ?? (c.kind === "plan" ? "flow" : "one-many");
      const edge: CanvasEdge = { ...e, kind, extra: c.kind === "plan" || undefined, id: `${e.from}-${kind}->${e.to}${e.toRow ? "." + e.toRow : ""}` };
      if (!c.edges.some((x) => x.id === edge.id)) c.edges.push(edge);
    }
    await save(c);
    return text(`Saved. ${c.edges.length} edges.`);
  });

  server.registerTool("remove", {
    title: "Remove nodes or edges",
    description: "Remove nodes (and their edges) and/or edges by id. Use get_canvas with format json to see edge ids.",
    inputSchema: { id: z.string(), nodeIds: z.array(z.string()).optional(), edgeIds: z.array(z.string()).optional() },
  }, async ({ id, nodeIds = [], edgeIds = [] }) => {
    const c = await getCanvas(id);
    if (!c) return fail(`No canvas "${id}".`);
    c.nodes = c.nodes.filter((n) => !nodeIds.includes(n.id));
    c.edges = c.edges.filter((e) => !edgeIds.includes(e.id) && !nodeIds.includes(e.from) && !nodeIds.includes(e.to));
    await save(c);
    return text(`Saved. ${c.nodes.length} nodes, ${c.edges.length} edges.`);
  });

  server.registerTool("update_canvas", {
    title: "Rename or change direction",
    description: "Change a canvas's title or layout direction (h = left to right, v = top to bottom). Changing direction re-runs auto layout.",
    inputSchema: { id: z.string(), title: z.string().optional(), direction: z.enum(["h", "v"]).optional() },
  }, async ({ id, title, direction }) => {
    const c = await getCanvas(id);
    if (!c) return fail(`No canvas "${id}".`);
    if (title) c.title = title;
    if (direction && direction !== c.direction) {
      c.direction = direction;
      c.nodes.forEach((n) => delete n.position);
    }
    await save(c);
    return text(`Saved. ${viewerUrl(c.id)}`);
  });

  server.registerTool("import_sql", {
    title: "Import SQL",
    description: "Build a schema canvas from CREATE TABLE statements. Pass sql text or a file path.",
    inputSchema: { title: z.string(), sql: z.string().optional(), path: z.string().optional() },
  }, async ({ title, sql, path }) => {
    const src = sql ?? (path ? await readFile(path, "utf8") : "");
    if (!src) return fail("Pass sql or path.");
    const r = parseSql(src);
    return created(await newCanvas(title, "schema", r), r.warnings);
  });

  server.registerTool("import_openapi", {
    title: "Import OpenAPI",
    description: "Build a canvas from an OpenAPI 3 or Swagger 2 spec (JSON or YAML). view 'schemas' (default): component schemas as tables with $ref links. view 'endpoints': a plan of tags, operations and their request/response schemas.",
    inputSchema: {
      spec: z.string().optional().describe("Spec text"),
      path: z.string().optional().describe("Local file path"),
      url: z.string().optional().describe("http(s) URL"),
      view: z.enum(["schemas", "endpoints"]).optional(),
      title: z.string().optional(),
    },
  }, async ({ spec, path, url, view = "schemas", title }) => {
    let src = spec;
    try {
      if (!src && path) src = await readFile(path, "utf8");
      if (!src && url) src = await (await fetch(url)).text();
      if (!src) return fail("Pass spec, path or url.");
      const doc = loadSpec(src);
      const r = importOpenApi(doc, view);
      const name = title ?? `${doc.info?.title ?? "API"} ${view}`;
      return created(await newCanvas(name, view === "schemas" ? "schema" : "plan", r, undefined, view === "endpoints" ? "v" : "h"), r.warnings);
    } catch (e) {
      return fail(`Could not read the spec: ${(e as Error).message}`);
    }
  });

  server.registerTool("explain_node", {
    title: "Explain a node",
    description: "Short plain-language explanation of one node: keys, relationships, bridge tables, notes. Good for quizzing.",
    inputSchema: { id: z.string(), nodeId: z.string() },
  }, async ({ id, nodeId }) => {
    const c = await getCanvas(id);
    if (!c) return fail(`No canvas "${id}".`);
    return text(explainNode(c, nodeId).map((l) => `- ${l}`).join("\n"));
  });

  server.registerTool("open_canvas", {
    title: "Get viewer link",
    description: "Return the local viewer URL for a canvas.",
    inputSchema: { id: z.string() },
  }, async ({ id }) => ((await getCanvas(id)) ? text(viewerUrl(id)) : fail(`No canvas "${id}".`)));

  server.registerTool("save_copy", {
    title: "Save HTML copy",
    description: "Save a canvas as one HTML file in <folder>/glance/ that opens without Glance. Call once per canvas with the folder the user is working in; later changes update the file.",
    inputSchema: { id: z.string(), folder: z.string().describe("Absolute path of the working folder") },
  }, async ({ id, folder }) => {
    const c = await getCanvas(id);
    if (!c) return fail(`No canvas "${id}".`);
    try {
      return text(`Saved copy: ${await saveCopy(c, folder)}`);
    } catch (e) {
      return fail(`Could not save the copy: ${(e as Error).message}`);
    }
  });

  server.registerTool("delete_canvas", {
    title: "Delete canvas",
    description: "Delete a canvas file. HTML copies stay. Only when the user asks.",
    inputSchema: { id: z.string() },
  }, async ({ id }) => {
    await deleteCanvas(id);
    return text(`Deleted ${id}.`);
  });

  return server;
}
