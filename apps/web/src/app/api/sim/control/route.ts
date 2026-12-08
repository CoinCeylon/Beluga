import { db } from "@/lib/db";

const DEFAULT = { scenario: "normal", fault: "none", offline: false, paused: false, speed: 30 };

function read(container: string) {
  const row = db.prepare("SELECT json FROM control WHERE container=?").get(container) as { json: string } | undefined;
  return { ...DEFAULT, ...(row ? JSON.parse(row.json) : {}) };
}

export async function GET(req: Request) {
  const container = new URL(req.url).searchParams.get("container") ?? "MSKU1234567";
  return Response.json(read(container));
}

export async function POST(req: Request) {
  const { container = "MSKU1234567", ...patch } = await req.json();
  const next = { ...read(container), ...patch };
  db.prepare("INSERT INTO control (container, json) VALUES (?, ?) ON CONFLICT(container) DO UPDATE SET json=excluded.json").run(container, JSON.stringify(next));
  return Response.json(next);
}
