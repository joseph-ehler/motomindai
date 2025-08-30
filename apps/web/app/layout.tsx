import './globals.css';

import { Toaster } from '@/components/ui/toaster';

export const metadata = { title: 'Garage Assistant', description: 'Manage your vehicles via chat.' };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className="h-full">
      <body className="min-h-screen bg-background text-foreground font-sans antialiased">
        {children}
        <Toaster />
      </body>
    </html>
  );
}
