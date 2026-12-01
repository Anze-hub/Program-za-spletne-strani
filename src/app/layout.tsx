import type { Metadata, Viewport } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: { default: 'WebLead AI', template: '%s · WebLead AI' },
  description: 'AI-powered business prospecting for Slovenia',
};

export const viewport: Viewport = { themeColor: '#070a12', width: 'device-width', initialScale: 1 };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
