import type { Metadata } from 'next';
import {
  Anonymous_Pro,
  DM_Sans,
  Instrument_Serif,
} from 'next/font/google';
import './globals.css';

const dmSans = DM_Sans({
  variable: '--font-dm-sans',
  subsets: ['latin'],
});

const instrumentSerif = Instrument_Serif({
  variable: '--font-instrument-serif',
  weight: '400',
  subsets: ['latin'],
});

const anonymousPro = Anonymous_Pro({
  variable: '--font-anonymous-pro',
  weight: ['400', '700'],
  subsets: ['latin'],
});

export const metadata: Metadata = {
  title: 'TripSplit — Collaborative Group Trip Planner',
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
      className={`${dmSans.variable} ${instrumentSerif.variable} ${anonymousPro.variable} h-full antialiased`}
    >
      <body className="min-h-full bg-[var(--bg)] text-[var(--text)] font-sans text-sm">
        {children}
      </body>
    </html>
  );
}
