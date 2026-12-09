import type { Metadata } from 'next';
import {
  DM_Mono,
  Instrument_Sans,
  Schibsted_Grotesk,
} from 'next/font/google';
import './globals.css';
import { RoleProvider } from '@/components/RoleProvider';
import { Sidebar } from '@/components/Sidebar';
import { isSupabaseConfigured } from '@/lib/supabase';

const schibsted = Schibsted_Grotesk({
  variable: '--font-schibsted',
  subsets: ['latin'],
  weight: ['600', '700'],
});

const instrument = Instrument_Sans({
  variable: '--font-instrument',
  subsets: ['latin'],
  weight: ['400', '500', '600'],
});

const dmMono = DM_Mono({
  variable: '--font-dm-mono',
  subsets: ['latin'],
  weight: ['400', '500'],
});

export const metadata: Metadata = {
  title: 'SIMRS Patologi',
  description: 'Sistem Informasi Manajemen Patologi Klinik dan Patologi Anatomi',
  icons: {
    icon: '/images/logo-rs.jpg',
    shortcut: '/images/logo-rs.jpg',
    apple: '/images/logo-rs.jpg',
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="id"
      className={`${schibsted.variable} ${instrument.variable} ${dmMono.variable} h-full antialiased`}
    >
      <body className="min-h-full">
        <RoleProvider>
          <Sidebar supabaseReady={isSupabaseConfigured}>{children}</Sidebar>
        </RoleProvider>
      </body>
    </html>
  );
}
