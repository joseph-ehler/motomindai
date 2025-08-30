import { Ok, Err, type Result } from "@/lib/result";

export type Vehicle = {
  id: string;
  name: string;
  createdAt: string;
  garageId: string | null;
  vin: string | null;
  modelYear: number | null;
  make: string | null;
  model: string | null;
  trim: string | null;
};

function mapRowToVehicle(row: any): Vehicle {
  return {
    id: row.id,
    name: row.name,
    createdAt: row.created_at ?? row.createdAt ?? "",
    garageId: row.garage_id ?? row.garageId ?? null,
    vin: row.vin ?? null,
    modelYear: row.model_year ?? row.modelYear ?? null,
    make: row.make ?? null,
    model: row.model ?? null,
    trim: row.trim ?? null,
  };
}

export async function listVehicles(supabase: any): Promise<Result<Vehicle[]>> {
  const { data, error } = await supabase
    .from("vehicles")
    .select("id, name, created_at, garage_id, vin, model_year, make, model, trim")
    .order("created_at", { ascending: false });

  if (error) return Err(error.message);
  return Ok((data ?? []).map(mapRowToVehicle));
}

export async function createVehicle(
  supabase: any,
  input: { name: string; createdBy: string; garageId?: string | null; vin?: string | null; modelYear?: number | null; make?: string | null; model?: string | null; trim?: string | null }
): Promise<Result<Vehicle>> {
  const { data, error } = await supabase
    .from("vehicles")
    .insert({
      name: input.name,
      created_by: input.createdBy,
      garage_id: input.garageId ?? null,
      vin: input.vin ?? null,
      model_year: input.modelYear ?? null,
      make: input.make ?? null,
      model: input.model ?? null,
      trim: input.trim ?? null,
    })
    .select("id, name, created_at, garage_id, vin, model_year, make, model, trim")
    .single();

  if (error) return Err(error.message);
  return Ok(mapRowToVehicle(data));
}

export async function updateVehicle(
  supabase: any,
  input: { id: string; name?: string; garageId?: string | null; vin?: string | null; modelYear?: number | null; make?: string | null; model?: string | null; trim?: string | null }
): Promise<Result<Vehicle>> {
  const patch: any = {}
  if (typeof input.name === 'string') patch.name = input.name
  if (input.garageId !== undefined) patch.garage_id = input.garageId
  if (input.vin !== undefined) patch.vin = input.vin
  if (input.modelYear !== undefined) patch.model_year = input.modelYear
  if (input.make !== undefined) patch.make = input.make
  if (input.model !== undefined) patch.model = input.model
  if (input.trim !== undefined) patch.trim = input.trim
  const { data, error } = await supabase
    .from('vehicles')
    .update(patch)
    .eq('id', input.id)
    .select('id, name, created_at, garage_id, vin, model_year, make, model, trim')
    .single()
  if (error) return Err(error.message)
  return Ok(mapRowToVehicle(data))
}

export async function deleteVehicle(
  supabase: any,
  id: string
): Promise<Result<null>> {
  const { error } = await supabase.from('vehicles').delete().eq('id', id)
  if (error) return Err(error.message)
  return Ok(null)
}
