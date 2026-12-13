import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ReactFlow, ReactFlowProvider, Background, Controls, MiniMap, useReactFlow,
  useNodesState, type Node, type Edge,
} from "@xyflow/react";
import type { Canvas } from "../../src/core/types";
import { explainNode } from "../../src/core/explain";
import { layout } from "./layout";
import { PlanNode, RelEdge, TableNode, type RelData } from "./flow";

const nodeTypes = { table: TableNode, plan: PlanNode };
const edgeTypes = { rel: RelEdge };
type ListItem = Pick<Canvas, "id" | "title" | "kind" | "updatedAt">;

const currentId = () => decodeURIComponent(location.hash.slice(1));
const savePositions = (id: string, positions: Record<string, { x: number; y: number } | null>) =>
  fetch(`/api/canvases/${encodeURIComponent(id)}/positions`, {
    method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ positions }),
  });

function depthOf(c: Canvas, id: string) {
  let d = 0;
  let n = c.nodes.find((x) => x.id === id);
  while (n?.parent && d < 50) { d++; n = c.nodes.find((x) => x.id === n!.parent); }
  return d;
}

function Board({ canvas, reload }: { canvas: Canvas; reload: () => void }) {
  const { fitView } = useReactFlow();
  const [sel, setSel] = useState<string | null>(null);
  const [nodes, setNodes, onNodesChange] = useNodesState<Node>([]);
  const dir = canvas.direction;
  const outline = canvas.kind === "plan" && dir === "v";

  const touching = useMemo(() => canvas.edges.filter((e) => sel && (e.from === sel || e.to === sel)), [canvas, sel]);
  const near = useMemo(() => new Set([sel, ...touching.flatMap((e) => [e.from, e.to])]), [sel, touching]);

  useEffect(() => {
    const pos = layout(canvas);
    setNodes(canvas.nodes.map((n) => {
      const hl = touching.flatMap((e) => [e.from === n.id ? e.fromRow : undefined, e.to === n.id ? e.toRow : undefined]).filter(Boolean) as string[];
      const dim = !!sel && !near.has(n.id);
      return canvas.kind === "schema"
        ? { id: n.id, type: "table", position: pos[n.id], selected: n.id === sel, data: { node: n, dir, dim, hl } }
        : { id: n.id, type: "plan", position: pos[n.id], selected: n.id === sel, data: { node: n, dir, dim, depth: depthOf(canvas, n.id), outline } };
    }));
  }, [canvas, sel, touching, near, dir, outline]);

  const edges: Edge<RelData>[] = useMemo(() => canvas.edges.map((e) => {
    const rowHandles = canvas.kind === "schema" && dir === "h" && e.from !== e.to;
    return {
      id: e.id, source: e.from, target: e.to, type: "rel",
      sourceHandle: rowHandles && e.fromRow ? `${e.fromRow}-s` : "n-s",
      targetHandle: rowHandles && e.toRow ? `${e.toRow}-t` : "n-t",
      data: { edge: e, on: !!sel && (e.from === sel || e.to === sel), dim: !!sel && e.from !== sel && e.to !== sel, elbow: outline && !e.extra },
    };
  }), [canvas, sel, dir, outline]);

  useEffect(() => { setSel(null); setTimeout(() => fitView({ padding: 0.15 }), 50); }, [canvas.id, dir, fitView]);

  const onDragStop = useCallback((_: unknown, n: Node) => savePositions(canvas.id, { [n.id]: n.position }), [canvas.id]);

  const tidy = async () => {
    await savePositions(canvas.id, Object.fromEntries(canvas.nodes.map((n) => [n.id, null])));
    reload();
    setTimeout(() => fitView({ padding: 0.15 }), 80);
  };
  const flip = async () => {
    // direction lives in the file so agents and the viewer agree; flip clears positions
    await fetch(`/api/canvases/${encodeURIComponent(canvas.id)}/positions`, {
      method: "PUT", headers: { "content-type": "application/json" },
      body: JSON.stringify({ positions: Object.fromEntries(canvas.nodes.map((n) => [n.id, null])), direction: dir === "h" ? "v" : "h" }),
    });
    reload();
  };

  const lines = sel ? explainNode(canvas, sel) : [];
  return (
    <div className="board">
      <div className="bar">
        <h1>{canvas.title}</h1>
        <button onClick={flip}>{dir === "h" ? "↔ Across" : "↕ Down"}</button>
        <button onClick={tidy}>Tidy</button>
      </div>
      <ReactFlow
        nodes={nodes} edges={edges} nodeTypes={nodeTypes} edgeTypes={edgeTypes}
        onNodesChange={onNodesChange} onNodeDragStop={onDragStop}
        onNodeClick={(_, n) => setSel(n.id)} onPaneClick={() => setSel(null)}
        nodesConnectable={false} minZoom={0.1} fitView proOptions={{ hideAttribution: true }} forceColorMode="dark"
      >
        <Background gap={22} size={1.4} />
        <Controls showInteractive={false} />
        <MiniMap pannable zoomable />
      </ReactFlow>
      {sel && (
        <div className="card">
          <div className="card-h"><h2>{sel}</h2><button aria-label="Close" onClick={() => setSel(null)}>×</button></div>
          <ul>{lines.map((l, i) => <li key={i}>{l}</li>)}</ul>
        </div>
      )}
    </div>
  );
}

export default function App() {
  const [list, setList] = useState<ListItem[]>([]);
  const [id, setId] = useState(currentId());
  const [canvas, setCanvas] = useState<Canvas | null>(null);

  const loadList = useCallback(() => fetch("/api/canvases").then((r) => r.json()).then(setList), []);
  const loadCanvas = useCallback(() => {
    if (!id) return setCanvas(null);
    fetch(`/api/canvases/${encodeURIComponent(id)}`).then((r) => (r.ok ? r.json() : null)).then(setCanvas);
  }, [id]);

  useEffect(() => { loadList(); }, [loadList]);
  useEffect(() => { loadCanvas(); }, [loadCanvas]);
  useEffect(() => {
    const on = () => setId(currentId());
    addEventListener("hashchange", on);
    return () => removeEventListener("hashchange", on);
  }, []);
  useEffect(() => {
    // live reload: any canvas file change -> refetch
    const es = new EventSource("/api/events");
    es.onmessage = () => { loadList(); loadCanvas(); };
    return () => es.close();
  }, [loadList, loadCanvas]);
  useEffect(() => { if (!id && list[0]) location.hash = encodeURIComponent(list[0].id); }, [id, list]);

  return (
    <div className="app">
      <nav className="side">
        <div className="brand">Study canvas</div>
        {list.map((c) => (
          <a key={c.id} href={`#${encodeURIComponent(c.id)}`} className={c.id === id ? "on" : ""}>
            <span>{c.title}</span><small>{c.kind}</small>
          </a>
        ))}
        {!list.length && <p className="muted">No canvases yet. Ask your agent to create one.</p>}
      </nav>
      <main>
        {canvas ? (
          <ReactFlowProvider><Board canvas={canvas} reload={loadCanvas} /></ReactFlowProvider>
        ) : (
          <div className="empty">Pick a canvas, or ask an agent: “make a study canvas of …”</div>
        )}
      </main>
    </div>
  );
}
