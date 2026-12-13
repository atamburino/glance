/**
 * The canvas format. Everything (MCP tools, importers, viewer) speaks this.
 * Stored as one JSON file per canvas. Keep it boring and diff-friendly.
 */

export type CanvasKind = "schema" | "plan";
export type Direction = "h" | "v"; // h = left to right, v = top to bottom

export interface Row {
  name: string;
  type?: string;
  pk?: boolean;
  required?: boolean;
  /** Foreign key target, e.g. { table: "Student", column: "id" } */
  fk?: { table: string; column?: string };
}

export interface CanvasNode {
  /** Unique within the canvas. For schema canvases this is the table name. */
  id: string;
  label: string;
  note?: string;
  /** Schema canvases: the table's columns */
  rows?: Row[];
  /** Plan canvases: parent node id from the outline (drives tree layout) */
  parent?: string;
  /** Saved position from the viewer. Missing = auto layout. */
  position?: { x: number; y: number };
}

export type EdgeKind = "one-many" | "one-one" | "extends" | "flow";

export interface CanvasEdge {
  id: string;
  /** For one-many: the "one" side (parent table). */
  from: string;
  /** For one-many: the "many" side (table holding the foreign key). */
  to: string;
  fromRow?: string;
  toRow?: string;
  label?: string;
  kind: EdgeKind;
  /** Plan canvases: true for explicit `A -> B` arrows, false for outline nesting */
  extra?: boolean;
}

export interface Canvas {
  id: string;
  title: string;
  kind: CanvasKind;
  direction: Direction;
  nodes: CanvasNode[];
  edges: CanvasEdge[];
  /** Source text if the canvas was built from the text format */
  source?: string;
  /** HTML copies to rewrite on every save (absolute paths) */
  exports?: string[];
  updatedAt: string;
}

export interface ParseResult {
  nodes: CanvasNode[];
  edges: CanvasEdge[];
  warnings: string[];
}
