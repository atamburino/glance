# test

Vitest. `npm test` runs everything.

- `core.test.ts`: parsers, importers, explain. Fast, no I/O beyond fixtures. Most new tests go here.
- `mcp.test.ts`: end to end. Spawns `dist/server/index.js` over stdio with a temp `GLANCE_DIR` and
  `GLANCE_NO_HTTP=1`, then calls tools like an agent would. Needs `npm run build` first (saved copies embed the built viewer).
- `fixtures/`: sample inputs. `petstore.yaml` covers $ref, arrays, allOf, enums, required.

Add a fixture when a bug comes from a real spec or SQL file: trim it to the smallest case that shows the bug.
Assert on ids, edge kinds and directions. Don't snapshot whole canvases; they change too often to be useful.
