'use client';

import { useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { zodResolver } from '@hookform/resolvers/zod';
import { supabaseBrowser } from '@/lib/supabaseClient';
import {
  Form,
  FormField,
  FormItem,
  FormLabel,
  FormControl,
  FormMessage
} from '@/components/ui/form';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from '@/components/ui/card';
import { Alert, AlertTitle, AlertDescription } from '@/components/ui/alert';

export default function LoginPage() {
  const supabase = supabaseBrowser();
  const [status, setStatus] = useState<'idle' | 'sending' | 'sent' | 'error'>('idle');
  const [message, setMessage] = useState('');
  const searchParams = useSearchParams();
  const callbackError = searchParams.get('error');

  const FormSchema = z.object({
    email: z.string().email('Please enter a valid email')
  });

  const form = useForm<z.infer<typeof FormSchema>>({
    resolver: zodResolver(FormSchema),
    defaultValues: { email: '' }
  });

  // Google OAuth is intentionally disabled until configured in Supabase
  // const signInWithGoogle = async () => {
  //   const siteUrl = process.env.NEXT_PUBLIC_SITE_URL!;
  //   const { error } = await supabase.auth.signInWithOAuth({
  //     provider: 'google',
  //     options: { redirectTo: `${siteUrl}/auth/callback` }
  //   });
  //   if (error) alert(error.message);
  // };

  const signInWithOtp = async (values: z.infer<typeof FormSchema>) => {
    setStatus('sending');
    setMessage('');
    try {
      const siteUrl = process.env.NEXT_PUBLIC_SITE_URL!;
      const { error } = await supabase.auth.signInWithOtp({
        email: values.email,
        options: { emailRedirectTo: `${siteUrl}/auth/callback` }
      });
      if (error) {
        setStatus('error');
        setMessage(error.message);
      } else {
        setStatus('sent');
        setMessage('Check your email for the magic link. If it does not arrive, check spam.');
      }
    } catch (err: any) {
      setStatus('error');
      setMessage(err?.message ?? 'Failed to send login link');
    }
  };

  return (
    <main className="container mx-auto max-w-md py-16">
      <Card>
        <CardHeader>
          <CardTitle>Garage Assistant</CardTitle>
          <CardDescription>Sign in to continue</CardDescription>
        </CardHeader>
        <CardContent>
          {/* Google sign-in is disabled until configured */}
          {/* <Button type="button" onClick={signInWithGoogle} variant="outline" className="w-full mb-4">
            Continue with Google
          </Button> */}

          <Form {...form}>
            <form onSubmit={form.handleSubmit(signInWithOtp)} className="grid gap-4">
              <FormField
                control={form.control}
                name="email"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Email (Magic link)</FormLabel>
                    <FormControl>
                      <Input type="email" placeholder="you@example.com" {...field} />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />

              <Button type="submit" disabled={status === 'sending'} className="w-full">
                {status === 'sending' ? 'Sending…' : 'Send Login Link'}
              </Button>

              {callbackError && (
                <Alert variant="destructive">
                  <AlertTitle>Sign-in error</AlertTitle>
                  <AlertDescription>{callbackError}</AlertDescription>
                </Alert>
              )}
              {message && !callbackError && (
                <Alert variant={status === 'error' ? 'destructive' : 'default'}>
                  <AlertDescription>{message}</AlertDescription>
                </Alert>
              )}
            </form>
          </Form>
        </CardContent>
      </Card>
    </main>
  );
}
