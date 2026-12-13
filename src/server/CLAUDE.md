# src/server: MCP tools and the viewer's HTTP server

One process does both. `index.ts` starts the HTTP server, then connects the MCP server over stdio.

## The one rule

stdout is the MCP protocol. Never `console.log` here. Use `console.error` for logs.

## Files

- `index.ts`: entry point. `GLANCE_NO_HTTP=1` skips the viewer (tests use this).
- `mcp.ts`: every tool, registered with `server.registerTool(name, { title, description, inputSchema }, handler)`.
  `inputSchema` is a zod raw shape (zod 4).
- `export.ts`: self-contained HTML copies. Save canvases with its `save()`, not `saveCanvas`, so copies stay current.
- `http.ts`: static viewer from `viewer/dist`, JSON API, server-sent events. If the port is taken, another
  agent's process is serving the same folder; it retries and takes over when that one exits.
- `INSTRUCTIONS` in `mcp.ts` tells every connecting agent when and how to draw. Change it there.

## HTTP API (used by the viewer)

- `GET /api/canvases`: list
- `GET /api/canvases/:id`: full canvas
- `PUT /api/canvases/:id/positions`: `{ positions: { [nodeId]: {x,y} | null }, direction?: "h" | "v" }`. null clears a position.
- `GET /api/events`: SSE, one message per changed canvas file

## Writing tools

- The description is a prompt for another agent. Say what it does, when to use it, and the input format. Short.
- Return compact text an agent can read (`summarize`), not raw JSON, unless asked (`get_canvas` with `format: "json"`).
- Use `fail()` for errors so `isError` is set. Name the bad input in the message.
- End create/import results with the viewer link (`viewerUrl`) so agents can hand it to the user.
- Load, change, `save`. The file watcher pushes the change to the viewer, so you never notify it yourself.
- Destructive tools (`delete_canvas`) say "only when the user asks" in their description.

## Adding a tool

1. Logic in `src/core/` if it's more than glue.
2. Register it in `mcp.ts`.
3. Add a call to `test/mcp.test.ts`.
4. Add a row to the tools table in `README.md`.
