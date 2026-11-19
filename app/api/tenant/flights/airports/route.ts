import { handleError, ok, requireApiRole } from "@/lib/api";

export async function GET() {
  try {
    await requireApiRole(["tenant", "tenant_employee"]);
    const response = await fetch("https://wrc.benzyinfotech.com/wp-content/uploads/2023/09/Airports.txt", { cache: "force-cache" });
    if (!response.ok) throw new Error("Unable to load airport list");
    return ok({ text: await response.text() });
  } catch (error) { return handleError(error); }
}
