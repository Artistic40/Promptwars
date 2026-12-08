import type { Metadata } from 'next';
import { Urbanist } from 'next/font/google';
import './globals.css';

const urbanist = Urbanist({
  variable: '--font-urbanist',
  weight: ['400', '500', '700'],
  subsets: ['latin'],
});

export const metadata: Metadata = {
  title: 'TripSplit — Collaborative Group Trip Planner',
  description:
    'Multi-stop trip timetable, shared expense ledger, and deterministic settlement plan.',
};

const THEME_INIT_SCRIPT = `(function(){try{var k='tripsplit_theme';var p=localStorage.getItem(k);var d=p==='dark'||(p!=='light'&&window.matchMedia('(prefers-color-scheme: dark)').matches);var t=d?'dark':'light';document.documentElement.setAttribute('data-theme',t);var m=document.querySelector('meta[name="theme-color"]');if(m)m.setAttribute('content',d?'#06141B':'#F6F5FA');}catch(e){}})();`;

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" suppressHydrationWarning className={`${urbanist.variable} h-full antialiased`}>
      <head>
        <meta name="theme-color" content="#F6F5FA" />
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
      </head>
      <body className="min-h-full bg-[var(--bg)] text-[var(--ink)] font-sans text-[16px]">
        {children}
      </body>
    </html>
  );
}
