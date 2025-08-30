import { supabaseServer } from '@/lib/supabaseServer'
import { listGarages } from '@/lib/repos/garages'
import { AddGarageForm } from '@/features/garages/add-garage-form'
import { GarageRowActions } from '@/features/garages/garage-row-actions'

export default async function GaragesPage() {
  const supabase = supabaseServer()
  const garagesRes = await listGarages(supabase)

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-semibold">Garages</h1>
      </div>
      <AddGarageForm />
      <div className="divide-y rounded-md border">
        {(garagesRes.ok ? garagesRes.value : []).map((g) => (
          <div key={g.id} className="flex items-center justify-between p-3 text-sm">
            <div className="font-medium">{g.name}</div>
            <div className="flex items-center gap-3">
              <div className="text-muted-foreground">{new Date(g.createdAt).toLocaleString()}</div>
              <GarageRowActions garage={{ id: g.id, name: g.name }} />
            </div>
          </div>
        ))}
        {!garagesRes.ok && (
          <div className="p-3 text-sm text-destructive">{garagesRes.error}</div>
        )}
        {garagesRes.ok && garagesRes.value.length === 0 && (
          <div className="p-3 text-sm text-muted-foreground">No garages yet.</div>
        )}
      </div>
    </div>
  )
}
