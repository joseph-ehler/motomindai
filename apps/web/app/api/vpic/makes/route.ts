import { NextResponse } from 'next/server'

export async function GET() {
  const url = 'https://vpic.nhtsa.dot.gov/api/vehicles/getallmakes?format=json'
  try {
    const resp = await fetch(url, { cache: 'force-cache' })
    if (!resp.ok) return NextResponse.json({ error: 'vPIC makes request failed' }, { status: 502 })
    const json = await resp.json()
    const results: Array<{ Make_ID?: number; Make_Name?: string }> = json?.Results ?? []
    const makes = results
      .map((r) => (typeof r.Make_Name === 'string' ? r.Make_Name.trim() : ''))
      .filter((s) => !!s)
      .sort((a, b) => a.localeCompare(b))
    const res = NextResponse.json({ makes })
    // Cache for a day, allow stale for a day
    res.headers.set('Cache-Control', 'public, max-age=86400, s-maxage=86400, stale-while-revalidate=86400')
    return res
  } catch {
    return NextResponse.json({ error: 'vPIC makes error' }, { status: 502 })
  }
}
