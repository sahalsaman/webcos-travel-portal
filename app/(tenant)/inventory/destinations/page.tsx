import { DataTable } from "@/components/data-table";
import { DestinationDrawer } from "@/components/destination-drawer";
import { Badge } from "@/components/badge";
import { StatusBadge } from "@/components/status-badge";
import { listTenantDestinations } from "@/lib/dashboard";
import { destinationImage } from "@/lib/images";
import { formatINR } from "@/lib/utils";
import type { DestinationDTO } from "@/types";

export default async function DestinationsInventoryPage() {
  const destinations = await listTenantDestinations() as DestinationDTO[];
  return <div className="space-y-5"><div className="flex flex-wrap items-center justify-between gap-3"><div><h2 className="text-xl font-bold">Destinations</h2><p className="text-sm text-muted-foreground">Destination content used across discovery and itineraries.</p></div>
    <div className="flex flex-wrap gap-x-6 gap-y-2 rounded-lg border border-border bg-secondary/30 px-4 py-3 text-sm"><Stat label="Destinations" value={destinations.length} /><Stat label="Active" value={destinations.filter((item) => item.status === "active").length} /><Stat label="Featured" value={destinations.filter((item) => item.featured).length} /><Stat label="Popular" value={destinations.filter((item) => item.popular).length} /></div><DestinationDrawer /></div>
    <DataTable label="destinations" minWidth="min-w-[780px]" columns={[{key:"destination",header:"Destination"},{key:"price",header:"Starting price"},{key:"tags",header:"Tags"},{key:"visibility",header:"Visibility"},{key:"status",header:"Status"},{key:"action",header:"Action",className:"text-right"}]} rows={destinations.map((item) => ({id:item._id,className:"align-top",cells:[<div key="destination" className="flex w-52 items-center gap-3"><div className="h-10 w-16 shrink-0 rounded-md bg-cover bg-center" style={{backgroundImage:`url(${JSON.stringify(item.images?.[0]||destinationImage(item.title)).slice(1,-1)})`}}/><div><p className="font-semibold">{item.title}</p><p>{item.country}</p></div></div>,<span key="price" className="font-semibold text-primary">{formatINR(item.basePrice)}</span>,<div key="tags" className="flex flex-wrap gap-1">{item.tags?.length?item.tags.slice(0,3).map(tag=><Badge key={tag} variant="secondary">{tag}</Badge>):<span className="text-xs text-muted-foreground">No tags</span>}{item.tags?.length>3?<Badge variant="outline">+{item.tags.length-3}</Badge>:null}</div>,<div key="visibility" className="space-y-1">{item.featured?<Badge variant="warning">Featured</Badge>:null}{item.popular?<Badge variant="accent">Popular</Badge>:null}{!item.featured&&!item.popular?<span className="text-xs text-muted-foreground">Standard</span>:null}</div>,<StatusBadge key="status" status={item.status}/>,<DestinationDrawer key="action" destination={item}/>]}))} empty={<div className="py-12 text-center text-sm text-muted-foreground">No destinations configured.</div>}/>
  </div>;
}

function Stat({ label, value }: { label: string; value: number }) { return <p><span className="text-muted-foreground">{label}:</span> <span className="font-bold">{value}</span></p>; }
