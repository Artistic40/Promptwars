import type { Metadata } from 'next';
import { DM_Sans, IBM_Plex_Mono, Source_Serif_4 } from 'next/font/google';
import './globals.css';

const dmSans = DM_Sans({
  variable: '--font-dm-sans',
  subsets: ['latin'],
});

const sourceSerif = Source_Serif_4({
  variable: '--font-source-serif',
  subsets: ['latin'],
});

const ibmPlexMono = IBM_Plex_Mono({
  variable: '--font-ibm-plex-mono',
  weight: ['400', '500', '600'],
  subsets: ['latin'],
});

export const metadata: Metadata = {
  title: 'TripSplit — Group Route & Expense Timetable',
  description:
    'Multi-stop trip timetable, shared expense ledger, and deterministic settlement plan.',
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className={`${dmSans.variable} ${sourceSerif.variable} ${ibmPlexMono.variable} h-full antialiased`}
    >
      <body className="min-h-full bg-[var(--bg-paper)] text-[var(--text-ink)] font-sans text-[14px]">
        {children}
      </body>
    </html>
  );
}
