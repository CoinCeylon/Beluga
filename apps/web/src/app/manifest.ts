import type { MetadataRoute } from 'next';

// Lets the phone add Beluga to its home screen, so handovers open full screen like an app (no app store needed).
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'Beluga · cold-chain proof',
    short_name: 'Beluga',
    description:
      "Confirm reefer handovers with your fingerprint and see the container's signed temperature.",
    start_url: '/shipment',
    scope: '/',
    display: 'standalone',
    background_color: '#050b14',
    theme_color: '#0a1626',
    icons: [
      { src: '/icon-192.png', sizes: '192x192', type: 'image/png' },
      { src: '/icon-512.png', sizes: '512x512', type: 'image/png' },
      { src: '/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
    shortcuts: [
      { name: 'Shipment and handovers', url: '/shipment' },
      { name: 'Live container', url: '/' },
      { name: 'Insurer claim file', url: '/insurer' },
    ],
  };
}
