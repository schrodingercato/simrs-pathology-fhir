import type { Metadata } from 'next';
import { IBM_Plex_Mono, IBM_Plex_Sans } from 'next/font/google';
import './globals.css';
import { RoleProvider } from '@/components/RoleProvider';
import { Sidebar } from '@/components/Sidebar';
import { isSupabaseConfigured } from '@/lib/supabase';

const ibmPlexSans = IBM_Plex_Sans({
  variable: '--font-ibm-plex-sans',
  subsets: ['latin'],
  weight: ['400', '500', '600', '700'],
});

const ibmPlexMono = IBM_Plex_Mono({
  variable: '--font-ibm-plex-mono',
  subsets: ['latin'],
  weight: ['400', '500', '600'],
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
      className={`${ibmPlexSans.variable} ${ibmPlexMono.variable} h-full antialiased`}
    >
      <body className="min-h-full">
        <RoleProvider>
          <Sidebar supabaseReady={isSupabaseConfigured}>{children}</Sidebar>
        </RoleProvider>
      </body>
    </html>
  );
}
