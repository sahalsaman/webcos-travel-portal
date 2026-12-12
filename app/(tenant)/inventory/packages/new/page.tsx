import { TripFormWithDraft } from "@/components/tenant/trip-form-with-draft";
import { listTenantDestinations, listTenantActivities, listTenantInventoryAssets, listTenantSuppliers } from "@/lib/dashboard";
import type { ActivityDTO, DestinationDTO, InventoryAssetDTO, SupplierDTO } from "@/types";

export default async function NewItineraryPage() {
  const [destinations, suppliers, hotels, vehicles, activities] = await Promise.all([listTenantDestinations() as Promise<DestinationDTO[]>, listTenantSuppliers() as Promise<SupplierDTO[]>, listTenantInventoryAssets("hotel") as Promise<InventoryAssetDTO[]>, listTenantInventoryAssets("vehicle") as Promise<InventoryAssetDTO[]>, listTenantActivities() as Promise<ActivityDTO[]>]);
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold">New Package</h1>
        <p className="text-muted-foreground">Create a scheduled or flexible travel Package</p>
      </div>
      <TripFormWithDraft destinations={destinations} suppliers={suppliers} hotels={hotels} vehicles={vehicles} activities={activities} />
    </div>
  );
}
