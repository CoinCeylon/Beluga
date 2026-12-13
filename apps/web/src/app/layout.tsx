import { DialogProvider } from '@/components/Dialogs';
import type { Metadata, Viewport } from 'next';
import {
  Atkinson_Hyperlegible_Mono,
  Atkinson_Hyperlegible_Next,
  Barlow_Semi_Condensed,
} from 'next/font/google';
import { Toaster } from 'sonner';
import './globals.css';

// Body: Atkinson Hyperlegible Next, drawn for people with low vision; every 1/l/I and 0/O is distinct, which matters for
// seal numbers and temperatures. Headings: Barlow Semi Condensed, close to the stencils on shipping containers.
// adjustFontFallback off: Next has no size metrics for these newer fonts and warned on every build.
const body = Atkinson_Hyperlegible_Next({
  variable: '--font-body',
  subsets: ['latin'],
  adjustFontFallback: false,
});
const heading = Barlow_Semi_Condensed({
  variable: '--font-heading',
  subsets: ['latin'],
  weight: ['500', '600', '700'],
});
const code = Atkinson_Hyperlegible_Mono({
  variable: '--font-code',
  subsets: ['latin'],
  adjustFontFallback: false,
});

export const metadata: Metadata = {
  title: 'Beluga · cold-chain proof',
  description:
    'A shared, tamper-evident temperature record for frozen seafood in reefer containers, linked to payment.',
  appleWebApp: { capable: true, title: 'Beluga', statusBarStyle: 'black-translucent' },
};

export const viewport: Viewport = { themeColor: '#0d1b26' };

// Applies the "show proof details" choice before the first paint, so nothing flickers.
const proofScript = `try{if(localStorage.getItem("beluga-proof")==="on")document.documentElement.dataset.proof="on"}catch(e){}`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html
      lang="en"
      className={`${body.variable} ${heading.variable} ${code.variable} h-full antialiased`}
      suppressHydrationWarning
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: proofScript }} />
      </head>
      <body className="min-h-full flex flex-col">
        <DialogProvider>{children}</DialogProvider>
        {/* Short messages (done, failed, waiting for the wallet) slide in here instead of shifting the page. */}
        <Toaster
          theme="dark"
          position="top-center"
          closeButton
          visibleToasts={4}
          toastOptions={{ className: 'beluga-toast' }}
        />
      </body>
    </html>
  );
}
