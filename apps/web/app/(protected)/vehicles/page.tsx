import { supabaseServer } from '@/lib/supabaseServer'
import { listVehicles } from '@/lib/repos/vehicles'
import { listGarages } from '@/lib/repos/garages'
import { AddVehicleForm } from '@/features/vehicles/add-vehicle-form'
import { Badge } from '@/components/ui/badge'
import { VehicleRowActions } from '@/features/vehicles/vehicle-row-actions'

export default async function VehiclesPage() {
  const supabase = supabaseServer()
  const [vehiclesRes, garagesRes] = await Promise.all([
    listVehicles(supabase),
    listGarages(supabase),
  ])
  const garages = garagesRes.ok ? garagesRes.value : []
  const garageNameById = new Map(garages.map((g) => [g.id, g.name]))

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-semibold">Vehicles</h1>
      </div>
      <AddVehicleForm garages={garages} />
      <div className="divide-y rounded-md border">
        {(vehiclesRes.ok ? vehiclesRes.value : []).map((v) => {
          const garageLabel = v.garageId ? garageNameById.get(v.garageId) ?? 'Assigned' : 'Unassigned'
          const badgeVariant = v.garageId ? 'secondary' : 'outline'
          return (
            <div key={v.id} className="flex items-center justify-between p-3 text-sm">
              <div className="flex items-center gap-3">
                <div className="font-medium">{v.name}</div>
                <Badge variant={badgeVariant as any}>{garageLabel}</Badge>
                {v.modelYear ? <Badge variant="outline">{v.modelYear}</Badge> : null}
                {v.make ? <Badge variant="outline">{v.make}</Badge> : null}
                {v.model ? <Badge variant="outline">{v.model}</Badge> : null}
                {v.trim ? <Badge variant="outline">{v.trim}</Badge> : null}
              </div>
              <div className="flex items-center gap-3">
                <div className="text-muted-foreground">{new Date(v.createdAt).toLocaleString()}</div>
                <VehicleRowActions vehicle={{ id: v.id, name: v.name, garageId: v.garageId }} garages={garages} />
              </div>
            </div>
          )
        })}
        {!vehiclesRes.ok && (
          <div className="p-3 text-sm text-destructive">{vehiclesRes.error}</div>
        )}
        {vehiclesRes.ok && vehiclesRes.value.length === 0 && (
          <div className="p-3 text-sm text-muted-foreground">No vehicles yet.</div>
        )}
      </div>
    </div>
  )
}

