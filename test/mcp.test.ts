/** End-to-end: spawn the built server over stdio and call tools like an agent would. Run `npm run build:server` first. */
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { once } from "node:events";
import { mkdtempSync, readFileSync } from "node:fs";
import { createServer, type AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const server = fileURLToPath(new URL("../dist/server/index.js", import.meta.url));
const textOf = (r: any) => r.content.map((c: any) => c.text).join("\n");
let client: Client;

beforeAll(async () => {
  const dir = mkdtempSync(join(tmpdir(), "glance-"));
  client = new Client({ name: "test", version: "0" });
  await client.connect(new StdioClientTransport({
    command: "node",
    args: [server],
    env: { ...process.env, GLANCE_DIR: dir, GLANCE_NO_HTTP: "1" } as Record<string, string>,
  }));
});
afterAll(() => client?.close());

describe("mcp", () => {
  it("tells agents how to draw", () => {
    expect(client.getInstructions()).toMatch(/viewer link/);
  });

  it("takes over the viewer when the port frees up", async () => {
    const holder = createServer().listen(0, "127.0.0.1");
    await once(holder, "listening");
    const { port } = holder.address() as AddressInfo;
    const other = new Client({ name: "test2", version: "0" });
    await other.connect(new StdioClientTransport({
      command: "node",
      args: [server],
      env: { ...process.env, GLANCE_DIR: mkdtempSync(join(tmpdir(), "glance-")), GLANCE_PORT: String(port) } as Record<string, string>,
    }));
    try {
      await new Promise((r) => setTimeout(r, 500)); // let it hit the busy port first
      holder.close();
      await expect.poll(async () => (await fetch(`http://127.0.0.1:${port}/api/canvases`)).status, { timeout: 8000 }).toBe(200);
    } finally {
      await other.close();
    }
  }, 15000);

  it("lists tools", async () => {
    const { tools } = await client.listTools();
    expect(tools.map((t) => t.name)).toEqual(expect.arrayContaining(["create_canvas", "import_openapi", "explain_node"]));
  });

  it("creates, edits and explains a canvas", async () => {
    const c = await client.callTool({ name: "create_canvas", arguments: { title: "Uni", kind: "schema", text: "Student\n  id pk\nCourse\n  id pk" } });
    expect(textOf(c)).toMatch(/id: uni/);
    await client.callTool({ name: "upsert_nodes", arguments: { id: "uni", nodes: [{ id: "Enrollment", rows: [
      { name: "student_id", pk: true, fk: { table: "Student", column: "id" } },
      { name: "course_id", pk: true, fk: { table: "Course", column: "id" } },
    ] }] } });
    const s = textOf(await client.callTool({ name: "get_canvas", arguments: { id: "uni" } }));
    expect(s).toMatch(/Student\.id -\[one-many\]-> Enrollment\.student_id/);
    const ex = textOf(await client.callTool({ name: "explain_node", arguments: { id: "uni", nodeId: "Enrollment" } }));
    expect(ex).toMatch(/Bridge table/);
  });

  it("saves an HTML copy and keeps it current", async () => {
    const folder = mkdtempSync(join(tmpdir(), "glance-work-"));
    await client.callTool({ name: "create_canvas", arguments: { title: "Week 2", kind: "plan", text: "Keys </script>" } });
    const r = textOf(await client.callTool({ name: "save_copy", arguments: { id: "week-2", folder } }));
    const file = join(folder, "glance", "week-2.html");
    expect(r).toContain(file);
    const html = readFileSync(file, "utf8");
    expect(html).toContain("<title>Week 2</title>");
    expect(html).toContain("Keys \\u003c/script>");
    expect(html).not.toMatch(/(src|href)="\/assets\//);

    await client.callTool({ name: "upsert_nodes", arguments: { id: "week-2", nodes: [{ id: "Normalization" }] } });
    expect(readFileSync(file, "utf8")).toContain('"Normalization"');

    const bad = await client.callTool({ name: "save_copy", arguments: { id: "week-2", folder: "relative" } });
    expect(bad.isError).toBe(true);
  });

  it("imports an OpenAPI file", async () => {
    const path = fileURLToPath(new URL("./fixtures/petstore.yaml", import.meta.url));
    const r = textOf(await client.callTool({ name: "import_openapi", arguments: { path } }));
    expect(r).toMatch(/3 nodes and 3 edges/);
  });
});
