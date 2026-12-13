# Glance

Local MCP server + React Flow viewer that turns schemas, SQL, OpenAPI specs and outlines into visual canvases.
Built for visual learning (database design coursework) and for exploring API specs. The owner learns best from
visuals and short text: keep anything user-facing (tool output, explain lines, UI copy) short and plain.

This file is the router. Each folder has its own CLAUDE.md with the details for that area.

## Where to go

| Task | Folder | Read |
| --- | --- | --- |
| Canvas format, text/SQL/OpenAPI parsing, explanations, storage | `src/core/` | `src/core/CLAUDE.md` |
| MCP tools, viewer HTTP API, live reload | `src/server/` | `src/server/CLAUDE.md` |
| Anything you see in the browser: nodes, edges, layout, styling | `viewer/` | `viewer/CLAUDE.md` |
| Tests and fixtures | `test/` | `test/CLAUDE.md` |

A change usually flows core → server → viewer. Example, a new importer: parser in core, tool in server, nothing in viewer
unless it needs a new node or edge look.

## How it fits together

```
agent ──stdio──> src/server/mcp.ts ──> src/core/* ──> ~/.glance/*.json
                                                            │ fs.watch + SSE
browser <── localhost:4747 <── src/server/http.ts ──────────┘
```

## Commands

- `npm run build`: server (tsc → dist/) + viewer (vite → viewer/dist/)
- `npm test`: vitest (build the server first; one test spawns it)
- `npm run typecheck`
- `npm run dev:viewer`: viewer hot reload, proxies /api to a running server
- `npm run inspect`: MCP Inspector against the built server

## Rules that apply everywhere

- `src/core/types.ts` is the contract between every part. Change it carefully: saved canvases on disk use it.
- Library versions are new (xyflow 13, zod 4, TS 7, vite 8, dagre 3). Check `node_modules/<pkg>/dist/*.d.ts`
  before trusting older docs or memory.
- Add or update a test with any behavior change. Run `npm run typecheck && npm test` before calling a task done.
- Keep each folder's CLAUDE.md current when you change how that folder works. Keep them short.

## Roadmap (pick from here)

1. Edges always leave right/bottom, so cycles loop across nodes → `viewer/`
2. `<Controls>` buttons show no icons → `viewer/`
3. Edit canvas text from the viewer → `viewer/` + `src/server/`
4. Normalization view (1NF → 2NF → 3NF steps) → `src/core/` + `viewer/`
5. Quiz mode: hide edges, guess, reveal with explain → `viewer/`
6. MCP Apps: render the canvas inline in clients that support it → `src/server/`
7. External `$ref` files in OpenAPI → `src/core/`
