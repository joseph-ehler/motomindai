import { NextResponse } from 'next/server'

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url)
  const make = (searchParams.get('make') || '').trim()
  const yearStr = (searchParams.get('year') || '').trim()
  const year = yearStr ? parseInt(yearStr, 10) : undefined
  if (!make || !year || !Number.isFinite(year)) {
    return NextResponse.json({ error: 'make and year are required' }, { status: 400 })
  }
  const url = `https://vpic.nhtsa.dot.gov/api/vehicles/GetModelsForMakeYear/make/${encodeURIComponent(make)}/modelyear/${encodeURIComponent(
    String(year)
  )}?format=json`
  try {
    const resp = await fetch(url, { cache: 'force-cache' })
    if (!resp.ok) return NextResponse.json({ error: 'vPIC models request failed' }, { status: 502 })
    const json = await resp.json()
    const results: Array<{ Model_Name?: string }> = json?.Results ?? []
    const set = new Set<string>()
    for (const r of results) {
      const m = typeof r.Model_Name === 'string' ? r.Model_Name.trim() : ''
      if (m) set.add(m)
    }
    const models = Array.from(set).sort((a, b) => a.localeCompare(b))
    const res = NextResponse.json({ models })
    res.headers.set('Cache-Control', 'public, max-age=86400, s-maxage=86400, stale-while-revalidate=86400')
    return res
  } catch {
    return NextResponse.json({ error: 'vPIC models error' }, { status: 502 })
  }
}
