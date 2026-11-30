import { tenantModel } from "@/lib/tenant-db";
import { connectDB } from "@/lib/db";
import { fail, handleError, ok, requireApiRole } from "@/lib/api";
import { supplierSchema } from "@/lib/validations";
import "@/models";
import Supplier from "@/models/Supplier";
import Hotel from "@/models/Hotel";
import Vehicle from "@/models/Vehicle";

type Ctx = { params: Promise<{ id: string }> };

export async function PATCH(request: Request, { params }: Ctx) {
  try {
    await requireApiRole(["tenant", "tenant_employee"]);
    const { id } = await params;
    const data = supplierSchema.partial().parse(await request.json());
    await connectDB();
    const supplier = await (await tenantModel(Supplier)).findByIdAndUpdate(
      id,
      {
        ...data,
        ...(data.email !== undefined ? { email: data.email.toLowerCase() } : {}),
        ...(data.countryCode ? { countryCode: data.countryCode.toUpperCase() } : {}),
      },
      { new: true, runValidators: true },
    ).lean();
    if (!supplier) return fail("Supplier not found", 404);
    return ok(supplier);
  } catch (err) {
    return handleError(err);
  }
}

export async function DELETE(_request: Request, { params }: Ctx) {
  try {
    await requireApiRole(["tenant", "tenant_employee"]);
    const { id } = await params;
    await connectDB();
    const [HotelModel, VehicleModel] = await Promise.all([tenantModel(Hotel), tenantModel(Vehicle)]);
    if (await HotelModel.exists({ supplier: id }) || await VehicleModel.exists({ supplier: id })) return fail("This supplier cannot be deleted because inventory is assigned to it.", 409);
    const item = await (await tenantModel(Supplier)).findByIdAndDelete(id);
    return item ? ok({ deleted: true }) : fail("Supplier not found", 404);
  } catch (error) { return handleError(error); }
}
