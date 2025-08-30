import { NextResponse } from 'next/server'
import { z } from 'zod'

const schema = z.object({
  vin: z
    .string()
    .transform((s) => s.trim().toUpperCase())
    .refine((s) => /^[A-HJ-NPR-Z0-9]{11,17}$/.test(s), 'Invalid VIN characters')
    .refine((s) => s.length === 17, 'VIN must be 17 characters'),
  modelYear: z.number().int().min(1900).max(2100).optional(),
})

function parseNumber(n: unknown): number | undefined {
  const x = typeof n === 'string' ? parseInt(n, 10) : typeof n === 'number' ? n : NaN
  return Number.isFinite(x) ? x : undefined
}

export async function POST(req: Request) {
  const body = await req.json().catch(() => ({}))
  const parsed = schema.safeParse(body)
  if (!parsed.success) {
    return NextResponse.json({ error: 'Invalid payload' }, { status: 400 })
  }

  const vin = parsed.data.vin
  const modelYear = parsed.data.modelYear

  const base = `https://vpic.nhtsa.dot.gov/api/vehicles/DecodeVINValues/${encodeURIComponent(vin)}`
  const url = new URL(base)
  url.searchParams.set('format', 'json')
  if (modelYear) url.searchParams.set('modelyear', String(modelYear))

  const resp = await fetch(url.toString(), { cache: 'no-store' })
  if (!resp.ok) {
    return NextResponse.json({ error: 'vPIC request failed' }, { status: 502 })
  }
  const json = await resp.json().catch(() => null)
  const result = json?.Results?.[0]
  if (!result) {
    return NextResponse.json({ error: 'Malformed vPIC response' }, { status: 502 })
  }

  const errorCode = typeof result.ErrorCode === 'string' ? result.ErrorCode : ''
  // vPIC sets ErrorCode to '0' for success
  const isOk = errorCode === '0'
  if (!isOk) {
    const msg = typeof result?.ErrorText === 'string' ? result.ErrorText : 'Unable to decode VIN'
    return NextResponse.json({ error: msg }, { status: 400 })
  }

  const decoded = {
    vin,
    year: parseNumber(result.ModelYear),
    make: typeof result.Make === 'string' && result.Make ? result.Make : undefined,
    model: typeof result.Model === 'string' && result.Model ? result.Model : undefined,
    trim: typeof result.Trim === 'string' && result.Trim ? result.Trim : undefined,
    bodyClass: typeof result.BodyClass === 'string' && result.BodyClass ? result.BodyClass : undefined,
    vehicleType: typeof result.VehicleType === 'string' && result.VehicleType ? result.VehicleType : undefined,
  }

  return NextResponse.json({ decode: decoded })
}
