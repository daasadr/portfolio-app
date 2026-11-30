'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { Copy, Check, UserPlus, X, Heart, BookOpen } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { useLocale } from '@/components/LocaleProvider';

interface FriendEntry { friendship_id: number; id: string; name: string; is_teacher: boolean; since: string | null }
interface FriendsData { available: boolean; code: string | null; friends: FriendEntry[]; incoming: FriendEntry[]; outgoing: FriendEntry[]; awaiting_guardian?: FriendEntry[] }

export default function FriendsPage() {
  const { t, intl } = useLocale();
  const [data, setData] = useState<FriendsData | null>(null);
  const [code, setCode] = useState('');
  const [sending, setSending] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [copied, setCopied] = useState(false);
  const [busy, setBusy] = useState<number | null>(null);

  const load = useCallback(async () => {
    const res = await fetch('/api/friends', { cache: 'no-store' });
    if (res.ok) setData(await res.json() as FriendsData);
  }, []);
  useEffect(() => { load(); }, [load]);

  async function sendRequest(e: React.FormEvent) {
    e.preventDefault();
    if (!code.trim()) return;
    setSending(true);
    setMessage(null);
    try {
      const res = await fetch('/api/friends', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ code }) });
      const json = await res.json().catch(() => ({})) as { message?: string };
      setMessage({ ok: res.ok, text: json.message ?? (res.ok ? t('Hotovo', 'Done') : t('Něco se nepovedlo.', 'Something went wrong.')) });
      if (res.ok) { setCode(''); await load(); }
    } finally {
      setSending(false);
    }
  }

  async function act(id: number, method: 'PATCH' | 'DELETE', body?: object) {
    setBusy(id);
    try {
      await fetch(`/api/friends/${id}`, { method, headers: { 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
      await load();
    } finally {
      setBusy(null);
    }
  }

  function copyCode() {
    if (!data?.code) return;
    navigator.clipboard?.writeText(data.code).then(() => { setCopied(true); setTimeout(() => setCopied(false), 1500); }).catch(() => {});
  }

  if (!data) {
    return <div className="flex items-center justify-center h-64"><div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-600" /></div>;
  }

  if (!data.available) {
    return (
      <div className="max-w-xl mx-auto py-16 text-center text-gray-600">
        <Heart className="h-10 w-10 mx-auto mb-3 text-rose-300" />
        <p>{t('Přátelé se na serveru právě připravují. Zkus to prosím později.', 'Friends are being set up on the server. Please try again later.')}</p>
      </div>
    );
  }

  return (
    <div className="max-w-3xl mx-auto space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-gray-900 flex items-center gap-2"><Heart className="h-6 w-6 text-rose-500" /> {t('Přátelé', 'Friends')}</h1>
        <p className="text-gray-600 text-sm mt-1">
          {t('Přátelé uvidí stránky, které jim ukážeš (👫 Přátelé a učitelé, 👤 Vybraní lidé nebo 🔗 Kdokoli s odkazem), a můžou na ně reagovat.',
            'Friends see the pages you show them (👫 Friends and teachers, 👤 Selected people or 🔗 Anyone with the link) and can react to them.')}
        </p>
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        <Card className="border-rose-200 bg-gradient-to-br from-rose-50 to-amber-50">
          <CardHeader className="pb-2">
            <CardTitle className="text-base">{t('Můj kód přítele', 'My friend code')}</CardTitle>
            <CardDescription>{t('Řekni ho nebo pošli kamarádovi, ať ti pošle žádost.', 'Tell it to a friend or send it, so they can send you a request.')}</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="flex items-center gap-2">
              <span className="font-mono text-2xl font-bold tracking-wider text-rose-700 select-all">{data.code ?? '—'}</span>
              <Button size="sm" variant="outline" onClick={copyCode} disabled={!data.code}>
                {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
                <span className="ml-1.5">{copied ? t('Zkopírováno', 'Copied') : t('Kopírovat', 'Copy')}</span>
              </Button>
            </div>
            <p className="mt-2 text-xs text-gray-500">{t('Dej ho jen lidem, které znáš. Kdo kód nemá, tě nenajde.', "Only give it to people you know. Without your code, nobody can find you.")}</p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-base">{t('Přidat přítele', 'Add a friend')}</CardTitle>
            <CardDescription>{t('Napiš kód, který ti kamarád dal.', 'Type the code your friend gave you.')}</CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={sendRequest} className="flex gap-2">
              <Input value={code} onChange={e => setCode(e.target.value)} placeholder="PP-7K3QXM" className="font-mono uppercase" maxLength={12} />
              <Button type="submit" disabled={sending || !code.trim()}>
                <UserPlus className="h-4 w-4 mr-1.5" />{sending ? t('Posílám…', 'Sending…') : t('Poslat', 'Send')}
              </Button>
            </form>
            {message && <p className={`mt-2 text-sm ${message.ok ? 'text-green-700' : 'text-red-600'}`}>{message.text}</p>}
          </CardContent>
        </Card>
      </div>

      {data.incoming.length > 0 && (
        <div>
          <h2 className="text-sm font-semibold text-gray-600 uppercase tracking-wide mb-2">{t('Žádosti pro tebe', 'Requests for you')}</h2>
          <div className="space-y-2">
            {data.incoming.map(f => (
              <Card key={f.friendship_id} className="border-amber-300 bg-amber-50/60">
                <CardContent className="pt-4 flex flex-wrap items-center justify-between gap-2">
                  <p className="font-medium text-gray-900">{f.name} <span className="font-normal text-gray-500">{t('ti posílá žádost o přátelství', 'wants to be your friend')}</span></p>
                  <div className="flex gap-2">
                    <Button size="sm" onClick={() => act(f.friendship_id, 'PATCH', { action: 'accept' })} disabled={busy === f.friendship_id} className="bg-green-600 hover:bg-green-700">
                      <Check className="h-4 w-4 mr-1" />{t('Přijmout', 'Accept')}
                    </Button>
                    <Button size="sm" variant="ghost" onClick={() => act(f.friendship_id, 'PATCH', { action: 'decline' })} disabled={busy === f.friendship_id} className="text-gray-500">
                      {t('Odmítnout', 'Decline')}
                    </Button>
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
        </div>
      )}

      <div>
        <h2 className="text-sm font-semibold text-gray-600 uppercase tracking-wide mb-2">{t('Moji přátelé', 'My friends')} ({data.friends.length})</h2>
        {data.friends.length === 0 ? (
          <Card className="bg-gray-50/60"><CardContent className="py-10 text-center text-sm text-gray-500">
            {t('Zatím tu nikdo není. Vyměň si kód s kamarádem a začněte si ukazovat, co tvoříte! 🌱', 'Nobody here yet. Swap codes with a friend and start showing each other what you make! 🌱')}
          </CardContent></Card>
        ) : (
          <div className="space-y-2">
            {data.friends.map(f => (
              <Card key={f.friendship_id}>
                <CardContent className="pt-4 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="font-medium text-gray-900">
                      {f.name}
                      {f.is_teacher && <span className="ml-2 rounded-full bg-indigo-100 px-2 py-0.5 text-[11px] font-medium text-indigo-700">{t('učitel', 'teacher')}</span>}
                    </p>
                    {f.since && <p className="text-xs text-gray-400">{t('Přátelé od', 'Friends since')} {new Date(f.since).toLocaleDateString(intl)}</p>}
                  </div>
                  <div className="flex gap-2">
                    <Link href={`/dashboard/people/${f.id}`}>
                      <Button size="sm" variant="outline"><BookOpen className="h-4 w-4 mr-1.5" />{t('Portfolio', 'Portfolio')}</Button>
                    </Link>
                    <Button size="sm" variant="ghost" className="text-red-400 hover:text-red-600" disabled={busy === f.friendship_id}
                      title={t('Odebrat z přátel', 'Remove friend')} aria-label={t('Odebrat z přátel', 'Remove friend')}
                      onClick={() => { if (confirm(t(`Opravdu ukončit přátelství (${f.name})? Stránky, které jste si vybrali jen pro sebe navzájem, přestanou být sdílené.`, `Really remove ${f.name} from your friends? Pages you picked just for each other will stop being shared.`))) act(f.friendship_id, 'DELETE'); }}>
                      <X className="h-4 w-4" />
                    </Button>
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
        )}
      </div>

      {(data.awaiting_guardian?.length ?? 0) > 0 && (
        <div>
          <h2 className="text-sm font-semibold text-gray-600 uppercase tracking-wide mb-2">{t('Čeká na schválení rodičem', 'Waiting for a parent to approve')}</h2>
          <div className="space-y-2">
            {data.awaiting_guardian!.map(f => (
              <Card key={f.friendship_id} className="bg-indigo-50/60 border-indigo-200">
                <CardContent className="pt-4 flex items-center justify-between gap-2">
                  <p className="text-gray-700">{f.name} <span className="text-xs text-indigo-700">· {t('oba jste řekli ano, teď ještě rodič', 'you both said yes, now a parent')} 👪</span></p>
                </CardContent>
              </Card>
            ))}
          </div>
        </div>
      )}

      {data.outgoing.length > 0 && (
        <div>
          <h2 className="text-sm font-semibold text-gray-600 uppercase tracking-wide mb-2">{t('Čekají na přijetí', 'Waiting to be accepted')}</h2>
          <div className="space-y-2">
            {data.outgoing.map(f => (
              <Card key={f.friendship_id} className="bg-gray-50/60">
                <CardContent className="pt-4 flex items-center justify-between gap-2">
                  <p className="text-gray-700">{f.name}</p>
                  <Button size="sm" variant="ghost" className="text-gray-500" disabled={busy === f.friendship_id} onClick={() => act(f.friendship_id, 'DELETE')}>
                    {t('Zrušit žádost', 'Cancel request')}
                  </Button>
                </CardContent>
              </Card>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
