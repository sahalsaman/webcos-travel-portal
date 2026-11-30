import { tenantModel } from "@/lib/tenant-db";
import { connectDB } from "@/lib/db";
import { fail, handleError, ok, requireApiRole } from "@/lib/api";
import { activitySchema } from "@/lib/validations";
import Activity from "@/models/Activity";
import ActivityBooking from "@/models/ActivityBooking";
import { collectCloudinaryUrls, removeUnusedCloudinaryImages } from "@/lib/cloudinary-media";

type Ctx = { params: Promise<{ id: string }> };
export async function PATCH(request: Request, { params }: Ctx) {
  try {
    await requireApiRole(["tenant", "tenant_employee"]);
    const { id } = await params;
    const data = activitySchema.partial().parse(await request.json());
    await connectDB();
    const ActivityModel = await tenantModel(Activity);
    const previous = await ActivityModel.findById(id).lean();
    const item = await ActivityModel.findByIdAndUpdate(id, data, { new: true }).lean();
    if (previous && item) await removeUnusedCloudinaryImages(collectCloudinaryUrls(previous));
    return item ? ok(item) : fail("Activity not found", 404);
  } catch (error) { return handleError(error); }
}

export async function DELETE(_request: Request, { params }: Ctx) {
  try {
    await requireApiRole(["tenant", "tenant_employee"]);
    const { id } = await params;
    await connectDB();
    if (await (await tenantModel(ActivityBooking)).exists({ activity: id })) return fail("This activity cannot be deleted because it has bookings.", 409);
    const item = await (await tenantModel(Activity)).findByIdAndDelete(id);
    return item ? ok({ deleted: true }) : fail("Activity not found", 404);
  } catch (error) { return handleError(error); }
}
