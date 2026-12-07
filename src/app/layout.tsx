import type { Metadata } from 'next';
import { Geist, Geist_Mono } from 'next/font/google';
import './globals.css';
import { RoleProvider } from '@/components/RoleProvider';
import { Sidebar } from '@/components/Sidebar';
import { isSupabaseConfigured } from '@/lib/supabase';

const geistSans = Geist({
  variable: '--font-geist-sans',
  subsets: ['latin'],
});

const geistMono = Geist_Mono({
  variable: '--font-geist-mono',
  subsets: ['latin'],
});

export const metadata: Metadata = {
  title: 'SIMRS Patologi | HL7 FHIR R4, LOINC, SNOMED CT',
  description:
    'Sistem Informasi Manajemen Rumah Sakit Modul Patologi Klinik & Patologi Anatomi Berstandar Internasional',
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="id"
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="min-h-full bg-slate-50 text-slate-900">
        <RoleProvider>
          <Sidebar supabaseReady={isSupabaseConfigured}>{children}</Sidebar>
        </RoleProvider>
      </body>
    </html>
  );
}
