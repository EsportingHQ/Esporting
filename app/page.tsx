import { Suspense } from 'react';
import type { Metadata } from 'next';
import HomeClient from './HomeClient';

export const metadata: Metadata = {
  title: { absolute: 'Live Esports Scores, Every Game | EsportingHQ' },
  description:
    'Live esports scores for Africa and beyond. Follow MLBB, eFootball, EA FC, CODM and more with real-time results, fixtures, brackets and standings on EsportingHQ.',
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
    <>
      <Suspense fallback={null}>
        <HomeClient />
      </Suspense>
      <section className="max-w-7xl mx-auto px-4 pb-10 text-sm text-text-muted space-y-2">
        <h2 className="font-display font-bold text-text-primary text-base">EsportingHQ: live esports scores for Africa</h2>
        <p>
          EsportingHQ (Esporting HQ) tracks live esports scores, results, fixtures, brackets and standings across Africa and the
          world. Follow African esports in one place: Mobile Legends: Bang Bang, eFootball, EA SPORTS FC, Call of Duty: Mobile,
          Free Fire, PUBG Mobile and more, from Nigerian leagues to international championships like the IESF World Esports
          Championship.
        </p>
        <p>Pick a game, open a match for the live timeline, lineups and stats, and follow your teams so you never miss a result.</p>
      </section>
    </>
  );
}
