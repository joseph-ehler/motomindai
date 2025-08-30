'use client'

import * as React from 'react'
import { useRouter } from 'next/navigation'
import { z } from 'zod'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from '@/components/ui/form'
import { useToast } from '@/hooks/use-toast'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'

const schema = z.object({
  name: z.string().min(1, 'Name is required').max(80, 'Keep it under 80 characters'),
  garageId: z.union([z.string().uuid(), z.literal('unassigned')]).optional(),
  vin: z.string().optional(),
  modelYear: z.union([z.string().trim().length(0), z.coerce.number().int().min(1900).max(2100)]).optional(),
  make: z.string().optional(),
  model: z.string().optional(),
  trim: z.string().optional(),
})

type Values = z.infer<typeof schema>

export function AddVehicleForm({ garages }: { garages: { id: string; name: string }[] }) {
  const router = useRouter()
  const { toast } = useToast()
  const [loading, setLoading] = React.useState(false)
  const form = useForm<Values>({ resolver: zodResolver(schema), defaultValues: { name: '', garageId: 'unassigned', vin: '', modelYear: '', make: '', model: '', trim: '' } })
  const [decoding, setDecoding] = React.useState(false)
  const vinValue = form.watch('vin') as string | undefined
  const yearWatch = form.watch('modelYear') as string | number | undefined
  const makeWatch = form.watch('make') as string | undefined

  const [makes, setMakes] = React.useState<string[]>([])
  const [models, setModels] = React.useState<string[]>([])
  const [loadingMakes, setLoadingMakes] = React.useState(false)
  const [loadingModels, setLoadingModels] = React.useState(false)

  React.useEffect(() => {
    let cancelled = false
    async function loadMakes() {
      setLoadingMakes(true)
      try {
        const res = await fetch('/api/vpic/makes', { method: 'GET' })
        const body = await res.json().catch(() => ({}))
        if (res.ok && Array.isArray(body?.makes)) {
          if (!cancelled) setMakes(body.makes)
        }
      } finally {
        if (!cancelled) setLoadingMakes(false)
      }
    }
    loadMakes()
    return () => {
      cancelled = true
    }
  }, [])

  React.useEffect(() => {
    // Clear model when dependencies change
    form.setValue('model', '')
    setModels([])
    const make = (makeWatch || '').trim()
    const yearNum = typeof yearWatch === 'number' ? yearWatch : parseInt(String(yearWatch || ''), 10)
    if (!make || !Number.isFinite(yearNum)) return
    let cancelled = false
    async function loadModels() {
      setLoadingModels(true)
      try {
        const res = await fetch(`/api/vpic/models?make=${encodeURIComponent(make)}&year=${encodeURIComponent(String(yearNum))}`)
        const body = await res.json().catch(() => ({}))
        if (res.ok && Array.isArray(body?.models)) {
          if (!cancelled) setModels(body.models)
        }
      } finally {
        if (!cancelled) setLoadingModels(false)
      }
    }
    loadModels()
    return () => {
      cancelled = true
    }
  }, [makeWatch, yearWatch])

  async function onSubmit(values: Values) {
    setLoading(true)
    try {
      const res = await fetch('/api/vehicles', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(values),
      })
      if (!res.ok) {
        const body = await res.json().catch(() => ({}))
        throw new Error(body?.error || 'Failed to create vehicle')
      }
      toast({ title: 'Vehicle created' })
      form.reset()
      router.refresh()
    } catch (e: any) {
      toast({ title: 'Error', description: e.message, variant: 'destructive' })
    } finally {
      setLoading(false)
    }
  }

  async function decodeVin() {
    const raw = (form.getValues('vin') as string | undefined) ?? ''
    const vin = raw.trim().toUpperCase()
    if (!vin) {
      toast({ title: 'Enter a VIN first', variant: 'destructive' })
      return
    }
    setDecoding(true)
    try {
      const res = await fetch('/api/vin', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ vin }),
      })
      const body = await res.json().catch(() => ({}))
      if (!res.ok) {
        throw new Error(body?.error || 'VIN decode failed')
      }
      const d = body?.decode ?? {}
      // Prefill fields if available
      if (typeof d.year === 'number') form.setValue('modelYear', d.year as any)
      if (typeof d.make === 'string') form.setValue('make', d.make)
      if (typeof d.model === 'string') form.setValue('model', d.model)
      if (typeof d.trim === 'string') form.setValue('trim', d.trim)
      const parts = [d.year, d.make, d.model, d.trim].filter(Boolean)
      if (parts.length === 0) {
        toast({ title: 'VIN decoded, but no recognizable fields', description: 'Try entering name manually' })
        return
      }
      const composed = parts.join(' ')
      form.setValue('name', composed, { shouldValidate: true })
      toast({ title: 'VIN decoded', description: composed })
    } catch (e: any) {
      toast({ title: 'Error', description: e.message, variant: 'destructive' })
    } finally {
      setDecoding(false)
    }
  }

  return (
    <Form {...form}>
      <form onSubmit={form.handleSubmit(onSubmit)} className="flex w-full flex-wrap gap-2">
        <FormField
          control={form.control}
          name="name"
          render={({ field }) => (
            <FormItem className="flex-1">
              <FormLabel className="sr-only">Vehicle name</FormLabel>
              <FormControl>
                <Input placeholder="New vehicle name" {...field} />
              </FormControl>
              <FormMessage />
            </FormItem>
          )}
        />
        <FormField
          control={form.control}
          name="vin"
          render={({ field }) => (
            <FormItem className="w-72">
              <FormLabel className="sr-only">VIN</FormLabel>
              <div className="flex items-center gap-2">
                <FormControl>
                  <Input
                    placeholder="VIN (optional)"
                    value={(field.value as string | undefined) ?? ''}
                    onChange={(e) => {
                      const up = e.target.value.toUpperCase().replace(/[^A-HJ-NPR-Z0-9]/g, '').slice(0, 17)
                      field.onChange(up)
                    }}
                  />
                </FormControl>
                <Button type="button" variant="outline" onClick={decodeVin} disabled={decoding || !(vinValue && vinValue.trim())}>
                  {decoding ? 'Decoding…' : 'Decode'}
                </Button>
              </div>
              <FormMessage />
            </FormItem>
          )}
        />
        <FormField
          control={form.control}
          name="modelYear"
          render={({ field }) => (
            <FormItem className="w-36">
              <FormLabel className="sr-only">Year</FormLabel>
              <Select
                onValueChange={(v) => field.onChange(v === '__clear__' ? '' : v)}
                value={field.value ? String(field.value) : undefined}
              >
                <FormControl>
                  <SelectTrigger>
                    <SelectValue placeholder="Year (optional)" />
                  </SelectTrigger>
                </FormControl>
                <SelectContent>
                  <SelectItem value="__clear__">Clear</SelectItem>
                  {Array.from({ length: new Date().getFullYear() - 1950 + 1 }, (_, i) => String(new Date().getFullYear() - i)).map((y) => (
                    <SelectItem key={y} value={y}>
                      {y}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <FormMessage />
            </FormItem>
          )}
        />
        <FormField
          control={form.control}
          name="make"
          render={({ field }) => (
            <FormItem className="w-48">
              <FormLabel className="sr-only">Make</FormLabel>
              <Select
                onValueChange={(v) => field.onChange(v === '__clear__' ? '' : v)}
                value={(field.value as string | undefined) || undefined}
                disabled={loadingMakes}
              >
                <FormControl>
                  <SelectTrigger>
                    <SelectValue placeholder={loadingMakes ? 'Loading makes…' : 'Make (optional)'} />
                  </SelectTrigger>
                </FormControl>
                <SelectContent>
                  <SelectItem value="__clear__">Clear</SelectItem>
                  {makes.map((m) => (
                    <SelectItem key={m} value={m}>
                      {m}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <FormMessage />
            </FormItem>
          )}
        />
        <FormField
          control={form.control}
          name="model"
          render={({ field }) => (
            <FormItem className="w-56">
              <FormLabel className="sr-only">Model</FormLabel>
              <Select
                onValueChange={(v) => field.onChange(v === '__clear__' ? '' : v)}
                value={(field.value as string | undefined) || undefined}
                disabled={loadingModels || !(makeWatch && (yearWatch ?? '') !== '')}
              >
                <FormControl>
                  <SelectTrigger>
                    <SelectValue placeholder={loadingModels ? 'Loading models…' : 'Model (optional)'} />
                  </SelectTrigger>
                </FormControl>
                <SelectContent>
                  <SelectItem value="__clear__">Clear</SelectItem>
                  {models.map((m) => (
                    <SelectItem key={m} value={m}>
                      {m}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <FormMessage />
            </FormItem>
          )}
        />
        <FormField
          control={form.control}
          name="trim"
          render={({ field }) => (
            <FormItem className="w-40">
              <FormLabel className="sr-only">Trim</FormLabel>
              <FormControl>
                <Input placeholder="Trim (optional)" {...field} />
              </FormControl>
              <FormMessage />
            </FormItem>
          )}
        />
        <FormField
          control={form.control}
          name="garageId"
          render={({ field }) => (
            <FormItem className="w-56">
              <FormLabel className="sr-only">Garage</FormLabel>
              <Select onValueChange={field.onChange} value={field.value ?? 'unassigned'}>
                <FormControl>
                  <SelectTrigger>
                    <SelectValue placeholder="Unassigned" />
                  </SelectTrigger>
                </FormControl>
                <SelectContent>
                  <SelectItem value="unassigned">Unassigned</SelectItem>
                  {garages.map((g) => (
                    <SelectItem key={g.id} value={g.id}>
                      {g.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <FormMessage />
            </FormItem>
          )}
        />
        <Button type="submit" disabled={loading} className="shrink-0">
          {loading ? 'Adding…' : 'Add'}
        </Button>
      </form>
    </Form>
  )
}

