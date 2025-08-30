import { Ok, Err, type Result } from "@/lib/result";

export type Garage = {
  id: string;
  name: string;
  createdAt: string;
};

function mapRowToGarage(row: any): Garage {
  return {
    id: row.id,
    name: row.name,
    createdAt: row.created_at ?? row.createdAt ?? "",
  };
}

export async function listGarages(supabase: any): Promise<Result<Garage[]>> {
  const { data, error } = await supabase
    .from("garages")
    .select("id, name, created_at")
    .order("created_at", { ascending: false });

  if (error) return Err(error.message);
  return Ok((data ?? []).map(mapRowToGarage));
}

export async function createGarage(
  supabase: any,
  input: { name: string; createdBy: string }
): Promise<Result<Garage>> {
  const { data, error } = await supabase
    .from("garages")
    .insert({ name: input.name, created_by: input.createdBy })
    .select("id, name, created_at")
    .single();

  if (error) return Err(error.message);
  return Ok(mapRowToGarage(data));
}

export async function updateGarage(
  supabase: any,
  input: { id: string; name: string }
): Promise<Result<Garage>> {
  const { data, error } = await supabase
    .from("garages")
    .update({ name: input.name })
    .eq("id", input.id)
    .select("id, name, created_at")
    .single();

  if (error) return Err(error.message);
  return Ok(mapRowToGarage(data));
}

export async function deleteGarage(
  supabase: any,
  id: string
): Promise<Result<null>> {
  const { error } = await supabase.from("garages").delete().eq("id", id);
  if (error) return Err(error.message);
  return Ok(null);
}
