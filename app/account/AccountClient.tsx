'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Star, Trophy, Users, Pencil, Check, Circle, LogOut } from 'lucide-react';
import { PublicNav } from '@/components/layout/public-nav';
import { Modal, modalButton, modalPrimary } from '@/components/ui/Modal';
import LogoUpload from '@/components/ui/LogoUpload';
import { createClient } from '@/lib/supabase/client';
import { useFavorites } from '@/hooks/useFavorites';
import { logout } from '@/lib/actions/auth';

interface Profile {
  id: string;
  username: string;
  display_name: string | null;
  avatar_url: string | null;
  bio: string | null;
  account_type: string | null;
  created_at: string;
}
interface OrgApp { status: string; org_name: string; review_note: string | null }

const TYPE_LABEL: Record<string, string> = {
  gamer: 'Gamer / Player',
  team_owner: 'Team owner',
  fan: 'Esports fan',
  organiser: 'Tournament organiser',
};
const input =
  'w-full bg-bg-void border border-border-line rounded px-3 py-2 text-sm font-body text-text-primary focus:outline-none focus:border-accent-readout';

export function AccountClient() {
  const router = useRouter();
  const { favorites } = useFavorites();
  const [profile, setProfile] = useState<Profile | null>(null);
  const [email, setEmail] = useState('');
  const [app, setApp] = useState<OrgApp | null>(null);
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState(false);

  useEffect(() => {
    const supabase = createClient();
    (async () => {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) return router.replace('/login?next=/account');
      // Admins, organisers and contributors keep their dashboards, not this profile
      const { data: roleRows } = await supabase
        .from('user_role_assignments').select('roles(name)').eq('user_id', user.id).is('revoked_at', null);
      const roleNames = ((roleRows as unknown as { roles: { name: string } | null }[]) ?? []).map((r) => r.roles?.name);
      if (roleNames.some((n) => n === 'super_admin' || n === 'organiser' || n === 'contributor')) {
        return router.replace('/dashboard-redirect');
      }
      setEmail(user.email ?? '');
      const [{ data: p }, { data: apps }] = await Promise.all([
        supabase.from('profiles').select('*').eq('id', user.id).maybeSingle(),
        supabase.from('organiser_applications').select('status, org_name, review_note')
          .eq('user_id', user.id).order('created_at', { ascending: false }).limit(1),
      ]);
      const meta = user.user_metadata ?? {};
      setProfile(
        (p as Profile | null) ?? {
          id: user.id,
          username: (user.email ?? 'player').split('@')[0],
          display_name: (meta.display_name as string) ?? null,
          avatar_url: null,
          bio: null,
          account_type: (meta.account_type as string) ?? null,
          created_at: user.created_at,
        },
      );
      setApp((apps?.[0] as OrgApp | undefined) ?? null);
      setLoading(false);
    })();
  }, [router]);

  if (loading || !profile) {
    return (
      <div className="min-h-screen bg-bg-void text-text-primary">
        <PublicNav />
        <main className="max-w-7xl mx-auto px-4 py-12"><p className="text-sm text-text-muted">Loading profile…</p></main>
      </div>
    );
  }

  const name = profile.display_name || profile.username;
  const type = profile.account_type;
  const teams = favorites.filter((f) => f.type === 'team');
  const comps = favorites.filter((f) => f.type === 'competition');
  const joined = new Date(profile.created_at).toLocaleDateString('en-GB', { month: 'long', year: 'numeric' });
  const checklist = [
    { done: Boolean(profile.avatar_url), label: 'Add a profile photo' },
    { done: Boolean(profile.bio), label: 'Write a short bio' },
    { done: favorites.length > 0, label: 'Follow a team or competition' },
  ];
  const showGameStats = type === 'gamer' || type === 'team_owner';
  const stats = [
    { label: 'Teams followed', value: teams.length },
    { label: 'Competitions followed', value: comps.length },
    ...(showGameStats
      ? [{ label: 'Matches', value: '—' }, { label: 'Wins', value: '—' }, { label: 'MVPs', value: '—' }]
      : []),
  ];

  return (
    <div className="flex-1 flex flex-col bg-bg-void text-text-primary min-h-screen">
      <PublicNav />
      <main className="max-w-7xl w-full mx-auto px-4 py-8 flex-1 grid grid-cols-1 lg:grid-cols-3 gap-8">
        <section className="lg:col-span-2 space-y-8">
          <div className="bg-bg-surface border border-border-line rounded p-6 flex flex-col sm:flex-row items-center sm:items-start gap-6">
            <div className="w-20 h-20 rounded bg-bg-void border border-border-line flex items-center justify-center font-display font-black text-3xl text-accent-readout shrink-0 overflow-hidden">
              {profile.avatar_url ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img loading="lazy" decoding="async" src={profile.avatar_url} alt="" className="w-full h-full object-cover" />
              ) : (
                name.substring(0, 2).toUpperCase()
              )}
            </div>
            <div className="space-y-3 text-center sm:text-left flex-1 min-w-0">
              <div>
                <h1 className="font-display font-black text-2xl tracking-wider uppercase leading-tight break-words">{name}</h1>
                <span className="text-xs font-data text-accent-readout">@{profile.username}</span>
              </div>
              <div className="flex flex-wrap justify-center sm:justify-start gap-2 text-[10px] font-display font-bold uppercase tracking-wider">
                {type && <span className="px-2 py-1 rounded border border-accent-readout/40 text-accent-readout">{TYPE_LABEL[type] ?? type}</span>}
                <span className="px-2 py-1 rounded border border-border-line text-text-muted">Member since {joined}</span>
              </div>
              <p className="text-xs text-text-muted max-w-lg leading-relaxed font-body">
                {profile.bio || 'No bio yet. Tell people who you are and what you play.'}
              </p>
              <button
                type="button"
                onClick={() => setEditing(true)}
                className="inline-flex items-center gap-2 border border-border-line hover:border-accent-readout/50 rounded px-3 py-1.5 text-xs font-display font-bold uppercase tracking-wider"
              >
                <Pencil className="w-3.5 h-3.5" /> Edit profile
              </button>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-4">
            {stats.map((s) => (
              <div key={s.label} className="bg-bg-surface border border-border-line p-4 rounded text-center">
                <span className="block text-[9px] text-text-muted font-display font-bold uppercase tracking-wider mb-1">{s.label}</span>
                <span className="font-data font-bold text-xl text-text-primary">{s.value}</span>
              </div>
            ))}
          </div>

          {showGameStats && (
            <div className="bg-bg-surface border border-border-line rounded p-6 text-center space-y-1">
              <Trophy className="w-6 h-6 text-text-muted mx-auto" />
              <p className="font-display font-bold text-sm uppercase tracking-wider">No match history yet</p>
              <p className="text-xs text-text-muted font-body">
                Your form, wins and previous matches show up here once you are linked to a team in a competition.
              </p>
            </div>
          )}

          <div className="bg-bg-surface border border-border-line rounded p-5 space-y-3">
            <div className="flex items-center gap-2 border-b border-border-line pb-2">
              <Star className="w-4 h-4 text-accent-favorite" />
              <h3 className="font-display font-bold text-sm tracking-wider uppercase">Following</h3>
            </div>
            {favorites.length === 0 ? (
              <p className="text-xs text-text-muted font-body">
                You are not following anything yet. Star a team or competition to see it here.{' '}
                <Link href="/competitions" className="text-accent-readout">Browse competitions</Link>
              </p>
            ) : (
              <div className="grid sm:grid-cols-2 gap-2">
                {favorites.map((f) => (
                  <Link
                    key={`${f.type}-${f.id}`}
                    href={f.type === 'team' ? `/teams/${f.id}` : `/competitions/${f.id}`}
                    className="flex items-center gap-3 p-3 bg-bg-void border border-border-line rounded hover:border-accent-readout/30 text-xs"
                  >
                    {f.type === 'team' ? <Users className="w-4 h-4 text-text-muted" /> : <Trophy className="w-4 h-4 text-text-muted" />}
                    <span className="font-display font-bold truncate">{f.name}</span>
                    <span className="ml-auto text-[10px] text-text-muted uppercase">{f.type}</span>
                  </Link>
                ))}
              </div>
            )}
          </div>
        </section>

        <aside className="space-y-6">
          <div className="bg-bg-surface border border-border-line rounded p-4 space-y-3">
            <h3 className="font-display font-bold text-sm tracking-wider uppercase border-b border-border-line pb-2">Complete your profile</h3>
            <ul className="space-y-2 text-xs font-body">
              {checklist.map((c) => (
                <li key={c.label} className="flex items-center gap-2">
                  {c.done ? <Check className="w-4 h-4 text-state-win" /> : <Circle className="w-4 h-4 text-text-muted" />}
                  <span className={c.done ? 'text-text-muted line-through' : 'text-text-primary'}>{c.label}</span>
                </li>
              ))}
            </ul>
          </div>

          {(type === 'organiser' || app) && (
            <div className="bg-bg-surface border border-border-line rounded p-4 space-y-3">
              <h3 className="font-display font-bold text-sm tracking-wider uppercase border-b border-border-line pb-2">Become a Tournament Organiser</h3>
              {app?.status === 'pending' && (
                <p className="text-xs text-text-primary leading-relaxed">
                  Your application for <strong>{app.org_name}</strong> is waiting for approval from Esporting. You can update it until then.
                </p>
              )}
              {app?.status === 'rejected' && (
                <p className="text-xs text-text-primary leading-relaxed">
                  Your last application was not approved.{app.review_note ? ` Note: ${app.review_note}` : ''}
                </p>
              )}
              {!app && <p className="text-xs text-text-muted leading-relaxed">Send your application so Esporting can approve you before you create competitions.</p>}
              <Link href="/apply-organiser" className="inline-block bg-accent-readout text-bg-void font-display font-black text-xs uppercase tracking-wider px-4 py-2 rounded">
                {app?.status === 'pending' ? 'View or update application' : 'Apply to be a TO'}
              </Link>
            </div>
          )}

          <div className="bg-bg-surface border border-border-line rounded p-4 space-y-3">
            <h3 className="font-display font-bold text-sm tracking-wider uppercase border-b border-border-line pb-2">Account</h3>
            <p className="text-xs font-body text-text-muted break-all">{email}</p>
            <div className="flex flex-col gap-2 text-xs">
              <Link href="/settings/notifications" className="text-accent-readout">Alert preferences</Link>
              <form action={logout}>
                <button type="submit" className="inline-flex items-center gap-2 text-text-muted hover:text-text-primary">
                  <LogOut className="w-3.5 h-3.5" /> Sign out
                </button>
              </form>
            </div>
          </div>
        </aside>
      </main>

      {editing && (
        <EditModal
          profile={profile}
          onClose={() => setEditing(false)}
          onSaved={(p) => { setProfile(p); setEditing(false); }}
        />
      )}
    </div>
  );
}

function EditModal({ profile, onClose, onSaved }: { profile: Profile; onClose: () => void; onSaved: (p: Profile) => void }) {
  const [displayName, setDisplayName] = useState(profile.display_name ?? '');
  const [username, setUsername] = useState(profile.username);
  const [bio, setBio] = useState(profile.bio ?? '');
  const [avatar, setAvatar] = useState<string | null>(profile.avatar_url);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save() {
    setError(null);
    const uname = username.trim().toLowerCase();
    if (!displayName.trim()) return setError('Enter your name');
    if (!/^[a-z0-9_]{3,20}$/.test(uname)) return setError('Username: 3–20 letters, numbers or underscores');
    setBusy(true);
    const { error: err } = await createClient()
      .from('profiles')
      .update({ display_name: displayName.trim(), username: uname, bio: bio.trim() || null, avatar_url: avatar })
      .eq('id', profile.id);
    setBusy(false);
    if (err) return setError(err.code === '23505' ? 'That username is taken' : err.message);
    onSaved({ ...profile, display_name: displayName.trim(), username: uname, bio: bio.trim() || null, avatar_url: avatar });
  }

  return (
    <Modal open title="Edit profile" onClose={onClose} busy={busy}>
      <div className="space-y-3">
        <LogoUpload value={avatar} onUploaded={setAvatar} label="Profile photo" />
        <div>
          <label className="block text-[10px] font-display font-bold uppercase tracking-wider text-text-muted mb-1">Name</label>
          <input className={input} value={displayName} onChange={(e) => setDisplayName(e.target.value)} />
        </div>
        <div>
          <label className="block text-[10px] font-display font-bold uppercase tracking-wider text-text-muted mb-1">Username</label>
          <input className={input} value={username} onChange={(e) => setUsername(e.target.value)} />
        </div>
        <div>
          <label className="block text-[10px] font-display font-bold uppercase tracking-wider text-text-muted mb-1">Bio</label>
          <textarea className={input} rows={3} maxLength={200} value={bio} onChange={(e) => setBio(e.target.value)} placeholder="What do you play? Which team do you back?" />
        </div>
        {error && <p className="text-xs text-state-alert">{error}</p>}
        <div className="flex justify-end gap-2">
          <button type="button" className={modalButton} onClick={onClose} disabled={busy}>Cancel</button>
          <button type="button" className={modalPrimary} onClick={save} disabled={busy}>{busy ? 'Saving…' : 'Save'}</button>
        </div>
      </div>
    </Modal>
  );
}
