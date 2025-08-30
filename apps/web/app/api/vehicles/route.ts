import { cookies } from 'next/headers'
import { NextResponse } from 'next/server'
import { createRouteHandlerClient } from '@supabase/auth-helpers-nextjs'
import { z } from 'zod'
import { createVehicle } from '@/lib/repos/vehicles'

const schema = z.object({
  name: z.string().min(1).max(80),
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

export async function POST(req: Request) {
  const supabase = createRouteHandlerClient({ cookies })
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }
  const body = await req.json().catch(() => ({}))
  const parsed = schema.safeParse(body)
  if (!parsed.success) {
    return NextResponse.json({ error: 'Invalid payload' }, { status: 400 })
  }
  // normalize garageId: 'unassigned' or undefined => null
  const garageId = parsed.data.garageId && parsed.data.garageId !== 'unassigned' ? parsed.data.garageId : null

  // If a garageId is provided, validate it is visible under RLS (i.e., belongs to the user)
  if (garageId) {
    const { data: g, error: gErr } = await supabase
      .from('garages')
      .select('id')
      .eq('id', garageId)
      .maybeSingle()
    if (gErr) return NextResponse.json({ error: 'Invalid garage' }, { status: 400 })
    if (!g) return NextResponse.json({ error: 'Garage not found' }, { status: 404 })
  }

  const vin = parsed.data.vin && parsed.data.vin !== '' ? parsed.data.vin : null
  const modelYear = typeof parsed.data.modelYear === 'number' ? parsed.data.modelYear : null
  const make = parsed.data.make && parsed.data.make !== '' ? parsed.data.make : null
  const model = parsed.data.model && parsed.data.model !== '' ? parsed.data.model : null
  const trim = parsed.data.trim && parsed.data.trim !== '' ? parsed.data.trim : null

  const res = await createVehicle(supabase, {
    name: parsed.data.name,
    createdBy: user.id,
    garageId,
    vin,
    modelYear,
    make,
    model,
    trim,
  })
  if (!res.ok) return NextResponse.json({ error: res.error }, { status: 400 })
  return NextResponse.json({ vehicle: res.value })
}
