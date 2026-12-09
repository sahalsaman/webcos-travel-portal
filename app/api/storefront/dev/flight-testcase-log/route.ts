import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { NextResponse } from "next/server";

/**
 * Development-only sink for the Benzy certification test runs.
 * Writes one log file per test case into `.flight-testcase-log/` so the
 * request/response evidence can be shared with Benzy. Disabled in production.
 */
export async function POST(request: Request) {
  if (process.env.NODE_ENV === "production") return NextResponse.json({ success: false, message: "Not available" }, { status: 404 });
  const { name, content } = await request.json() as { name?: string; content?: string };
  const safeName = String(name || "").replace(/[^A-Za-z0-9 ,().&-]/g, "").trim().slice(0, 160);
  if (!safeName || typeof content !== "string") return NextResponse.json({ success: false, message: "name and content are required" }, { status: 422 });
  const directory = path.join(process.cwd(), ".flight-testcase-log");
  await mkdir(directory, { recursive: true });
  await writeFile(path.join(directory, safeName), content, "utf8");
  return NextResponse.json({ success: true, file: `.flight-testcase-log/${safeName}`, bytes: Buffer.byteLength(content) });
}

/** Development-only: serves the certification runner script from `.flight-testcase-log/.runner/`. */
export async function GET(request: Request) {
  if (process.env.NODE_ENV === "production") return NextResponse.json({ success: false, message: "Not available" }, { status: 404 });
  const name = String(new URL(request.url).searchParams.get("runner") || "").replace(/[^A-Za-z0-9_.-]/g, "");
  if (!name) return NextResponse.json({ success: false, message: "runner is required" }, { status: 422 });
  try {
    return new NextResponse(await readFile(path.join(process.cwd(), ".flight-testcase-log", ".runner", name), "utf8"), { headers: { "content-type": "text/plain; charset=utf-8" } });
  } catch { return NextResponse.json({ success: false, message: "Not found" }, { status: 404 }); }
}
