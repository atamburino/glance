# Glance

Give any agent tools to draw schemas, SQL, OpenAPI specs and plans as interactive canvases.
Open the viewer in your browser and watch them appear.

## Setup

```bash
npm install
npm run build
```

### Claude Code

```bash
claude mcp add --scope user glance -- node /absolute/path/to/glance/dist/server/index.js
```

### Claude Desktop / Cursor (JSON config)

```json
{
  "mcpServers": {
    "glance": {
      "command": "node",
      "args": ["/absolute/path/to/glance/dist/server/index.js"]
    }
  }
}
```

The viewer runs at **http://localhost:4747** while any agent has the server running.
`--scope user` makes Glance available to Claude Code sessions in every folder.

## Try it

Ask your agent:

- "Make a Glance canvas of a library database: books, authors, members, loans."
- "Import our openapi.yaml into Glance, schemas view." (Works with the same spec your codegen uses.)
- "Import the endpoints view too."
- "Explain the Loan table from my Glance canvas."

## Tools

| Tool | What it does |
| --- | --- |
| `create_canvas` | New canvas, optionally from the text format in one call |
| `set_canvas_text` | Rebuild a canvas from text, keeping positions |
| `upsert_nodes` / `add_edges` / `remove` | Small edits |
| `import_sql` | CREATE TABLE statements → ER diagram |
| `import_openapi` | Spec (text, file or URL) → schema diagram or endpoint map |
| `explain_node` | Short plain-language explanation of one node |
| `get_canvas` / `list_canvases` / `open_canvas` | Read and link |
| `save_copy` | HTML file in your working folder that opens without Glance |
| `update_canvas` / `delete_canvas` | Rename, flip direction, delete |

## Text format

```
Student
  id pk int
  name text
Enrollment
  student_id pk fk > Student.id
  # notes start with #
```

Plans: one idea per line, indent to nest, `A -> B: label` for extra arrows.

## Settings

- `GLANCE_DIR` – where canvases live (default `~/.glance`)
- `GLANCE_PORT` – viewer port (default 4747)
- `GLANCE_NO_HTTP=1` – run tools only, no viewer
