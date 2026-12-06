import type { Repo } from "../types";

// A fictional sample repository, written for GuideHub's demo mode.
// It is not a real GitHub project.

const files: Repo["files"] = [
  {
    path: "README.md",
    language: "Markdown",
    purpose: "What the app does and how to run it.",
    symbols: [],
    content: `# sketchpad

A tiny drawing app in the browser. Pick a colour, draw with the mouse
or a pen, undo strokes, and your sketch is kept in localStorage.

## Develop

npm install
npm run dev

Open http://localhost:5173.
`,
  },
  {
    path: "package.json",
    language: "JSON",
    purpose: "Scripts and dependencies.",
    symbols: ["dev", "build", "preview"],
    content: `{
  "name": "sketchpad",
  "private": true,
  "type": "module",
  "scripts": {
    "dev": "vite",
    "build": "tsc && vite build",
    "preview": "vite preview"
  },
  "dependencies": {
    "react": "^18.3.1",
    "react-dom": "^18.3.1"
  },
  "devDependencies": {
    "@vitejs/plugin-react": "^4.3.0",
    "typescript": "^5.4.5",
    "vite": "^5.2.11"
  }
}
`,
  },
  {
    path: "index.html",
    language: "HTML",
    purpose: "Vite HTML entry that loads src/main.tsx.",
    symbols: ["root"],
    content: `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <title>sketchpad</title>
  </head>
  <body>
    <div id="root"></div>
    <script type="module" src="/src/main.tsx"></script>
  </body>
</html>
`,
  },
  {
    path: "src/main.tsx",
    language: "TypeScript",
    purpose: "Mounts the React app.",
    symbols: [],
    content: `import React from "react";
import ReactDOM from "react-dom/client";
import { App } from "./App";

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
`,
  },
  {
    path: "src/App.tsx",
    language: "TypeScript",
    purpose: "Layout: toolbar, palette and canvas; owns colour and size state.",
    symbols: ["App"],
    content: `import { useState } from "react";
import { Canvas } from "./canvas/Canvas";
import { useStrokes } from "./canvas/useStrokes";
import { PALETTE } from "./tools/palette";

export function App() {
  const [color, setColor] = useState(PALETTE[0]);
  const [size, setSize] = useState(4);
  const strokes = useStrokes();

  return (
    <main className="app">
      <header className="toolbar">
        {PALETTE.map((c) => (
          <button key={c} style={{ background: c }} onClick={() => setColor(c)} />
        ))}
        <input type="range" min={1} max={24} value={size} onChange={(e) => setSize(+e.target.value)} />
        <button onClick={strokes.undo}>Undo</button>
        <button onClick={strokes.clear}>Clear</button>
      </header>
      <Canvas color={color} size={size} strokes={strokes} />
    </main>
  );
}
`,
  },
  {
    path: "src/canvas/useStrokes.ts",
    language: "TypeScript",
    purpose: "Stroke state: add, undo, clear, persisted on every change.",
    symbols: ["useStrokes", "Stroke"],
    content: `import { useEffect, useState } from "react";
import { loadSketch, saveSketch } from "../storage/localSave";

export interface Stroke {
  color: string;
  size: number;
  points: [number, number][];
}

export function useStrokes() {
  const [strokes, setStrokes] = useState<Stroke[]>(() => loadSketch());

  useEffect(() => {
    saveSketch(strokes);
  }, [strokes]);

  return {
    strokes,
    add: (s: Stroke) => setStrokes((prev) => [...prev, s]),
    undo: () => setStrokes((prev) => prev.slice(0, -1)),
    clear: () => setStrokes([]),
  };
}
`,
  },
  {
    path: "src/canvas/Canvas.tsx",
    language: "TypeScript",
    purpose: "Pointer handling and drawing to a 2D canvas.",
    symbols: ["Canvas", "redraw"],
    content: `import { useEffect, useRef } from "react";
import type { Stroke } from "./useStrokes";

function redraw(ctx: CanvasRenderingContext2D, strokes: Stroke[]) {
  ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height);
  for (const s of strokes) {
    ctx.strokeStyle = s.color;
    ctx.lineWidth = s.size;
    ctx.beginPath();
    s.points.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
    ctx.stroke();
  }
}

export function Canvas({ color, size, strokes }: any) {
  const ref = useRef<HTMLCanvasElement>(null);
  const current = useRef<Stroke | null>(null);

  useEffect(() => {
    const ctx = ref.current!.getContext("2d")!;
    redraw(ctx, strokes.strokes);
  }, [strokes.strokes]);

  const onPointerDown = (e: React.PointerEvent) => {
    current.current = { color, size, points: [[e.nativeEvent.offsetX, e.nativeEvent.offsetY]] };
  };
  const onPointerMove = (e: React.PointerEvent) => {
    current.current?.points.push([e.nativeEvent.offsetX, e.nativeEvent.offsetY]);
  };
  const onPointerUp = () => {
    if (current.current) strokes.add(current.current);
    current.current = null;
  };

  return <canvas ref={ref} width={800} height={600} onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={onPointerUp} />;
}
`,
  },
  {
    path: "src/tools/palette.ts",
    language: "TypeScript",
    purpose: "The fixed colour palette.",
    symbols: ["PALETTE"],
    content: `export const PALETTE = ["#1f1d2b", "#e4572e", "#f3a712", "#29335c", "#669bbc"];
`,
  },
  {
    path: "src/storage/localSave.ts",
    language: "TypeScript",
    purpose: "Reads and writes strokes to localStorage.",
    symbols: ["loadSketch", "saveSketch", "KEY"],
    content: `import type { Stroke } from "../canvas/useStrokes";

const KEY = "sketchpad:v1";

export function loadSketch(): Stroke[] {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? "[]");
  } catch {
    return [];
  }
}

export function saveSketch(strokes: Stroke[]) {
  localStorage.setItem(KEY, JSON.stringify(strokes));
}
`,
  },
];

export const sketchpad: Repo = {
  slug: "sketchpad",
  owner: "guidehub-samples",
  name: "sketchpad",
  description: "A tiny React + Vite drawing app that saves sketches in the browser.",
  defaultBranch: "main",
  commitSha: "c41e9b07a2d35f8e61b0c97d4a2e5f13b8d06a7e",
  analyzedAt: "2026-12-04T09:05:00Z",
  color: "#8FA6F5",
  stack: ["TypeScript", "React", "Vite", "Canvas API"],
  languages: [
    { name: "TypeScript", pct: 82 },
    { name: "JSON", pct: 9 },
    { name: "HTML", pct: 4 },
    { name: "Markdown", pct: 5 },
  ],
  summary:
    "sketchpad is a single-page React app built with Vite. App holds the colour and brush size, useStrokes holds the list of strokes and saves it to localStorage on every change, and Canvas turns pointer events into strokes and redraws the whole canvas when the list changes. There is no backend.",
  setup: [
    { label: "Install dependencies", command: "npm install", cite: { path: "README.md", find: "npm install" } },
    { label: "Start the dev server", command: "npm run dev", cite: { path: "package.json", find: '"dev"' } },
    { label: "Production build", command: "npm run build", cite: { path: "package.json", find: '"build"' } },
  ],
  entryPoints: [
    { path: "index.html", role: "Vite loads this first; it pulls in src/main.tsx.", cite: { path: "index.html", find: "<script type=" } },
    { path: "src/main.tsx", role: "Mounts <App /> into #root.", cite: { path: "src/main.tsx", find: "ReactDOM.createRoot", lines: 5 } },
  ],
  modules: [
    { id: "shell", name: "App shell", summary: "Mount point and layout.", paths: ["index.html", "src/main.tsx", "src/App.tsx"], dependsOn: ["canvas", "tools"], evidence: "inspected" },
    { id: "canvas", name: "Canvas", summary: "Pointer input, stroke state and drawing.", paths: ["src/canvas/Canvas.tsx", "src/canvas/useStrokes.ts"], dependsOn: ["storage"], evidence: "inspected" },
    { id: "tools", name: "Tools", summary: "Palette constants.", paths: ["src/tools/palette.ts"], dependsOn: [], evidence: "inspected" },
    { id: "storage", name: "Storage", summary: "localStorage persistence.", paths: ["src/storage/localSave.ts"], dependsOn: [], evidence: "inspected" },
  ],
  readingPath: [
    { path: "README.md", minutes: 1, teaches: "What it does and the dev command." },
    { path: "src/App.tsx", minutes: 3, teaches: "Which state lives where and the toolbar." },
    { path: "src/canvas/useStrokes.ts", minutes: 3, teaches: "Undo and persistence in one hook." },
    { path: "src/canvas/Canvas.tsx", minutes: 4, teaches: "From pointer events to pixels." },
    { path: "src/storage/localSave.ts", minutes: 1, teaches: "The storage key and failure handling." },
  ],
  unknowns: [
    "No tests were found.",
    "Canvas size is fixed at 800×600; there is no handling for resize or high-DPI screens.",
  ],
  suggestedQuestions: ["How does undo work?", "Where are sketches saved?", "How is a stroke drawn?", "Is there a backend?"],
  answers: [
    {
      keywords: ["undo"],
      question: "How does undo work?",
      answer:
        "The Undo button calls strokes.undo from useStrokes, which drops the last stroke from the array. The save effect then writes the shorter list to localStorage, and Canvas redraws everything because strokes changed.",
      cites: [
        { path: "src/App.tsx", find: "strokes.undo" },
        { path: "src/canvas/useStrokes.ts", find: "undo: ()" },
        { path: "src/canvas/Canvas.tsx", find: "redraw(ctx, strokes.strokes)" },
      ],
      confidence: "high",
    },
    {
      keywords: ["save"],
      question: "Where are sketches saved?",
      answer:
        "In the browser's localStorage under the key sketchpad:v1. useStrokes loads it once on start and saves after every change. Corrupt data falls back to an empty sketch.",
      cites: [
        { path: "src/storage/localSave.ts", find: "const KEY" },
        { path: "src/canvas/useStrokes.ts", find: "useEffect(() => {", lines: 3 },
        { path: "src/storage/localSave.ts", find: "} catch {", lines: 2 },
      ],
      confidence: "high",
    },
    {
      keywords: ["stroke", "drawn"],
      question: "How is a stroke drawn?",
      answer:
        "Pointer down starts a stroke with the current colour and size, pointer move appends points, and pointer up commits it through strokes.add. redraw clears the canvas and replays every stroke as a path.",
      cites: [
        { path: "src/canvas/Canvas.tsx", find: "const onPointerDown", lines: 10 },
        { path: "src/canvas/Canvas.tsx", find: "function redraw", lines: 10 },
      ],
      confidence: "high",
    },
    {
      keywords: ["backend"],
      question: "Is there a backend?",
      answer: "No. The only dependencies are React and React DOM, and persistence is localStorage.",
      cites: [
        { path: "package.json", find: '"dependencies"', lines: 4 },
        { path: "src/storage/localSave.ts", find: "localStorage.setItem" },
      ],
      confidence: "high",
    },
  ],
  files,
};
