import type { MetadataRoute } from 'next';

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'TripSplit',
    short_name: 'TripSplit',
    description: 'Plan the route and split every trip expense fairly.',
    start_url: '/',
    display: 'standalone',
    background_color: '#F6F5FA',
    theme_color: '#06141B',
    icons: [
      {
        src: '/icon-192.png',
        sizes: '192x192',
        type: 'image/png',
      },
      {
        src: '/icon-512.png',
        sizes: '512x512',
        type: 'image/png',
      },
    ],
  };
}
