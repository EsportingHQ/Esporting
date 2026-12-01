import { Suspense } from 'react';
import type { Metadata } from 'next';
import HomeClient from './HomeClient';

export const metadata: Metadata = {
  title: { absolute: 'Live Esports Scores, Every Game | EsportingHQ' },
  description:
    'Watch live match feeds, real-time score updates, and upcoming esports fixtures.',
  alternates: {
    canonical: '/',
  },
  openGraph: {
    title: 'Live Esports Scores, Every Game | EsportingHQ',
    description:
      'Watch live match feeds, real-time score updates, and upcoming esports fixtures.',
    url: 'https://esportinghq.com',
  },
};

export default function HomePage() {
  return (
    <Suspense fallback={null}>
      <HomeClient />
    </Suspense>
  );
}
