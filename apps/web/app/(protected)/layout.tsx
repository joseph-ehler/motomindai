import Link from "next/link";
import { supabaseServer } from "@/lib/supabaseServer";
import { UserMenu } from "@/components/user-menu";

export default async function ProtectedLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const supabase = supabaseServer();
  const { data } = await supabase.auth.getUser();
  const email = data.user?.email ?? "";

  return (
    <div className="min-h-screen bg-background text-foreground">
      <header className="border-b">
        <div className="container mx-auto flex h-14 items-center justify-between px-4">
          <div className="flex items-center gap-6">
            <Link href="/dashboard" className="font-semibold">
              Garage Assistant
            </Link>
            <nav className="hidden md:flex items-center gap-4 text-sm text-muted-foreground">
              <Link href="/dashboard" className="hover:text-foreground">
                Dashboard
              </Link>
              <Link href="/garages" className="hover:text-foreground">
                Garages
              </Link>
              <Link href="/vehicles" className="hover:text-foreground">
                Vehicles
              </Link>
            </nav>
          </div>
          <div className="flex items-center gap-2">
            <UserMenu email={email} />
          </div>
        </div>
      </header>
      <main className="container mx-auto px-4 py-6">{children}</main>
    </div>
  );
}
