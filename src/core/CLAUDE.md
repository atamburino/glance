# src/core: the canvas format and everything that produces or reads it

Pure TypeScript. No MCP, no HTTP, no React. The viewer imports `types.ts` and `explain.ts` directly, so those two
must stay browser-safe (no `node:` imports).

## Files

- `types.ts`: the canvas format. `Canvas` → `nodes` + `edges`. One JSON file per canvas on disk.
- `text.ts`: the two plain-text formats (schema, plan) and `linkForeignKeys`.
- `sql.ts`: CREATE TABLE → schema nodes. Pragmatic regex + paren scanning, not a grammar.
- `openapi.ts`: OpenAPI 3 / Swagger 2 → canvas. `schemas` view (tables) and `endpoints` view (plan tree).
- `explain.ts`: short explanation lines for one node. Shared by the viewer card and the `explain_node` tool.
- `store.ts`: file storage (node only). `GLANCE_DIR` overrides `~/.glance`. Writes are tmp + rename.
- `index.ts`: browser-safe exports. `store.ts` is deliberately not re-exported.

## Conventions

- Every importer returns `ParseResult { nodes, edges, warnings }`. Warnings are short sentences for an agent to relay.
- Schema importers put foreign keys on rows (`row.fk`) and call `linkForeignKeys` to make edges. Don't build FK edges by hand.
- Edge direction: `one-many` goes from the "one" side to the "many" side (the table holding the FK). `extends` goes
  from parent to child. `one-one` goes from the container to the thing it holds. The viewer's markers depend on this.
- Node ids: table name for schemas, the line text for plans. Ids are matched case-insensitively when linking.
- Leave `position` alone in importers. It belongs to the viewer.

## explain.ts style

Each line is one short sentence a student can read at a glance. No jargon unless the course uses it (PK, FK,
composite key, bridge table, many-to-many are fine). Add a new insight as a new line, not a longer line.

## Adding an importer

1. `src/core/<name>.ts` returning `ParseResult`, exported from `index.ts` if browser-safe.
2. A fixture in `test/fixtures/` and cases in `test/core.test.ts`.
3. A tool in `src/server/mcp.ts` (see `src/server/CLAUDE.md`).
