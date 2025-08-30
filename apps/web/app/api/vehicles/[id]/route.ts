'use server'

import { cookies } from 'next/headers'
import { NextResponse } from 'next/server'
import { createRouteHandlerClient } from '@supabase/auth-helpers-nextjs'
import { z } from 'zod'
import { updateVehicle, deleteVehicle } from '@/lib/repos/vehicles'

const patchSchema = z.object({
  name: z.string().min(1).max(80).optional(),
  garageId: z.union([z.string().uuid(), z.literal('unassigned')]).optional(),
  vin: z
    .string()
    .trim()
    .transform((s) => s.toUpperCase())
    .refine((s) => s === '' || /^[A-HJ-NPR-Z0-9]{17}$/.test(s), 'VIN must be 17 chars A-HJ-NPR-Z0-9')
    .optional(),
  modelYear: z.union([
    z.string().trim().length(0),
    z.coerce.number().int().min(1900).max(2100),
  ]).optional(),
  make: z.string().trim().min(1).max(80).optional(),
  model: z.string().trim().min(1).max(120).optional(),
  trim: z.string().trim().max(80).optional(),
})

export async function PATCH(
  req: Request,
  { params }: { params: { id: string } }
) {
  const supabase = createRouteHandlerClient({ cookies })
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const body = await req.json().catch(() => ({}))
  const parsed = patchSchema.safeParse(body)
  if (!parsed.success) return NextResponse.json({ error: 'Invalid payload' }, { status: 400 })

  const patch: { name?: string; garageId?: string | null; vin?: string | null; modelYear?: number | null; make?: string | null; model?: string | null; trim?: string | null } = {}
  if (typeof parsed.data.name === 'string') patch.name = parsed.data.name
  if (parsed.data.garageId !== undefined) {
    patch.garageId = parsed.data.garageId === 'unassigned' ? null : parsed.data.garageId
  }
  if (parsed.data.vin !== undefined) {
    patch.vin = parsed.data.vin && parsed.data.vin !== '' ? parsed.data.vin : null
  }
  if (parsed.data.modelYear !== undefined) {
    patch.modelYear = typeof parsed.data.modelYear === 'number' ? parsed.data.modelYear : null
  }
  if (parsed.data.make !== undefined) {
    patch.make = parsed.data.make && parsed.data.make !== '' ? parsed.data.make : null
  }
  if (parsed.data.model !== undefined) {
    patch.model = parsed.data.model && parsed.data.model !== '' ? parsed.data.model : null
  }
  if (parsed.data.trim !== undefined) {
    patch.trim = parsed.data.trim && parsed.data.trim !== '' ? parsed.data.trim : null
  }

  // If a garageId is provided, validate it exists and is visible under RLS
  if (patch.garageId) {
    const { data: g, error: gErr } = await supabase
      .from('garages')
      .select('id')
      .eq('id', patch.garageId)
      .maybeSingle()
    if (gErr) return NextResponse.json({ error: 'Invalid garage' }, { status: 400 })
    if (!g) return NextResponse.json({ error: 'Garage not found' }, { status: 404 })
  }

  if (!('name' in patch) && !('garageId' in patch) && !('vin' in patch) && !('modelYear' in patch) && !('make' in patch) && !('model' in patch) && !('trim' in patch)) {
    return NextResponse.json({ error: 'No fields to update' }, { status: 400 })
  }

  const res = await updateVehicle(supabase, { id: params.id, ...patch })
  if (!res.ok) return NextResponse.json({ error: res.error }, { status: 400 })
  return NextResponse.json({ vehicle: res.value })
}

export async function DELETE(
  _req: Request,
  { params }: { params: { id: string } }
) {
  const supabase = createRouteHandlerClient({ cookies })
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const res = await deleteVehicle(supabase, params.id)
  if (!res.ok) return NextResponse.json({ error: res.error }, { status: 400 })
  return new NextResponse(null, { status: 204 })
}
