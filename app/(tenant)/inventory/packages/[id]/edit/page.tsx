import { notFound } from "next/navigation";
import { TripForm } from "@/components/trip-form";
import { getTenantTripById, listTenantDestinations, listTenantActivities, listTenantInventoryAssets, listTenantSuppliers } from "@/lib/dashboard";
import type { ActivityDTO, DestinationDTO, InventoryAssetDTO, SupplierDTO, TripDTO } from "@/types";

export default async function EditPackagePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const [trip, destinations, suppliers, hotels, vehicles, activities] = await Promise.all([
    getTenantTripById(id) as Promise<TripDTO | null>,
    listTenantDestinations() as Promise<DestinationDTO[]>,
    listTenantSuppliers() as Promise<SupplierDTO[]>,
    listTenantInventoryAssets("hotel") as Promise<InventoryAssetDTO[]>,
    listTenantInventoryAssets("vehicle") as Promise<InventoryAssetDTO[]>,
    listTenantActivities() as Promise<ActivityDTO[]>,
  ]);
  if (!trip) notFound();
  return <div className="space-y-6"><div><h1 className="text-2xl font-bold">Edit Package</h1><p className="text-muted-foreground">{trip.title}</p></div><TripForm trip={trip} destinations={destinations} suppliers={suppliers} hotels={hotels} vehicles={vehicles} activities={activities} /></div>;
}
