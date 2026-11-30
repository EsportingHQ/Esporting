import type { Metadata } from 'next';
import { AccountClient } from './AccountClient';

export const metadata: Metadata = { title: 'My profile', robots: { index: false } };

export default function AccountPage() {
  return <AccountClient />;
}
