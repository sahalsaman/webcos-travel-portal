import { NextResponse } from "next/server";
import { benzyCallsSince, benzyRecorderEnabled } from "@/lib/benzy-call-recorder";
import { getBusiness } from "@/lib/business";
import { resetBenzyTokenForDev } from "@/lib/benzy-flight";

/** Development-only: Benzy supplier calls of the current business since `?since=<ISO time>`. */
export async function GET(request: Request) {
  if (!benzyRecorderEnabled) return NextResponse.json({ success: false, message: "Not available" }, { status: 404 });
  const business = await getBusiness();
  const since = new URL(request.url).searchParams.get("since") || "";
  return NextResponse.json({ success: true, data: benzyCallsSince(business.slug, since) });
}

/** Development-only: `{ "resetToken": true }` makes the next supplier call start with a fresh Signature. */
export async function POST(request: Request) {
  if (!benzyRecorderEnabled) return NextResponse.json({ success: false, message: "Not available" }, { status: 404 });
  await getBusiness();
  const body = await request.json().catch(() => ({})) as { resetToken?: boolean };
  if (body.resetToken) resetBenzyTokenForDev();
  return NextResponse.json({ success: true });
}
