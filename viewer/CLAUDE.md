# viewer: what you see in the browser

Vite + React 19 + `@xyflow/react` v13 + `@dagrejs/dagre` v3. Built to `viewer/dist`, served by `src/server/http.ts`.
Read-only today except dragging (saves positions), Tidy, and the Across/Down toggle.

## Files

- `src/App.tsx`: canvas list, live reload (EventSource), `Board` (React Flow, focus mode, explain card).
- `src/flow.tsx`: `TableNode`, `PlanNode`, and `RelEdge`, which draws crow's foot, bar and arrow markers by hand.
- `src/layout.ts`: positions. dagre for most canvases; plans going down use an indented outline tree instead.
  `sizeOf` estimates node size so layout needs no render pass. Keep it in sync with the CSS sizes.
- `src/styles.css`: all styling. Tokens at the top, light and dark through `light-dark()`.
  Dark is forced (`color-scheme: dark` here, `forceColorMode="dark"` on `<ReactFlow>`; xyflow 13 has no `colorMode` prop); the light values stay for a future toggle.

## How things connect

- Saved HTML copies set `window.__GLANCE__`: `App` then shows that one canvas with no server. New features must
  work there too (no `/api` calls in `Board`). The build must stay one JS and one CSS file.

- Table rows have their own handles (`<row>-s` on the right, `<row>-t` on the left) when direction is `h`.
  Node-level handles are `n-s` and `n-t`. Edges pick row handles when `fromRow`/`toRow` exist.
- Markers come from the edge direction convention in `src/core/CLAUDE.md`: one-many = bar at source, crow's foot at target.
- Focus mode: clicking a node sets `sel`, which dims unrelated nodes/edges, highlights linked rows, animates
  linked edges, and shows `explainNode` lines in the card.

## xyflow 13 gotchas

- No `applyNodeChanges` export. Use `useNodesState`.
- `OnNodesChange` takes a `NodeChangeset`, not an array.
- Check `node_modules/@xyflow/react/dist/index.d.ts` before using an API from older docs.

## Design voice

Dark by default. White, black, one signal red (`--red`), one grey. Archivo. Thick black table headers. Few words on screen:
the owner learns visually, so new features should show, not tell. One purposeful animation (the focused edge flow),
off under reduced motion. Must work at phone width (sidebar becomes a top strip under 800px).

## Checking your work

`npm run build`, then run the server with a few canvases (`test/fixtures/petstore.yaml` via `import_openapi`)
and look at it in a browser. Playwright is handy for screenshots.
