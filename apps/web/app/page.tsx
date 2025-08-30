import { redirect } from 'next/navigation';
import { supabaseServer } from '@/lib/supabaseServer';

export default async function HomePage() {
  const supabase = supabaseServer();
  const { data } = await supabase.auth.getUser();
  if (data.user) redirect('/dashboard');
  redirect('/login');
}
