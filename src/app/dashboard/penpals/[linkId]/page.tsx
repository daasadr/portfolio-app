'use client';

import { use, useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { ArrowLeft, Send, Flag, Ban } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useLocale } from '@/components/LocaleProvider';
import { AGE_GROUP_LABEL, LETTER_MAX_LEN, countryName, flag, hasOffAppContact, type AgeGroup } from '@/lib/penpals';
import { loadDraft, discardDraft, useDraftAutosave } from '@/lib/drafts';

interface Letter { id: number; mine: boolean; body: string; created_at: string }
interface Other { first_name: string; country: string | null; age_group: AgeGroup | null }

export default function LettersPage({ params }: { params: Promise<{ linkId: string }> }) {
  const { linkId } = use(params);
  const { t, intl } = useLocale();
  const [letters, setLetters] = useState<Letter[] | null>(null);
  const [status, setStatus] = useState('');
  const [other, setOther] = useState<Other | null>(null);
  const [error, setError] = useState('');
  const draftKey = `letter:${linkId}`;
  const [text, setText] = useState(() => loadDraft<string>(draftKey)?.data ?? '');
  const [sending, setSending] = useState(false);
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);
  useDraftAutosave(draftKey, text, v => !v.trim());

  const load = useCallback(async () => {
    const [lr, or] = await Promise.all([
      fetch(`/api/penpals/${linkId}/letters`, { cache: 'no-store' }),
      fetch('/api/penpals', { cache: 'no-store' }),
    ]);
    const lj = await lr.json().catch(() => ({})) as { letters?: Letter[]; status?: string; message?: string };
    if (!lr.ok) { setError(lj.message ?? t('Nenalezeno', 'Not found')); return; }
    setLetters(lj.letters ?? []);
    setStatus(lj.status ?? '');
    const oj = await or.json().catch(() => ({})) as { penpals?: { link_id: number; other: Other }[] };
    setOther(oj.penpals?.find(p => String(p.link_id) === linkId)?.other ?? null);
    window.dispatchEvent(new Event('pp-letters-read'));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [linkId]);
  useEffect(() => { load(); }, [load]);

  async function send() {
    setSending(true);
    setNote(null);
    const res = await fetch(`/api/penpals/${linkId}/letters`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ body: text }) });
    const json = await res.json().catch(() => ({})) as { message?: string };
    setSending(false);
    if (res.ok) { setText(''); discardDraft(draftKey); setNote({ ok: true, text: t('Dopis odeslán ✉️', 'Letter sent ✉️') }); await load(); }
    else setNote({ ok: false, text: json.message ?? t('Dopis se nepodařilo odeslat.', 'Could not send the letter.') });
  }

  async function report(letterId?: number) {
    const reason = prompt(t('Co se stalo? (Napiš pár slov — pomůže to správci.)', 'What happened? (A few words help the administrator.)'));
    if (reason === null) return;
    const res = await fetch('/api/penpals/report', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ link_id: linkId, letter_id: letterId, reason }) });
    const json = await res.json().catch(() => ({})) as { message?: string };
    alert(json.message ?? '');
    await load();
  }
  async function act(action: 'end' | 'block') {
    const q = action === 'block'
      ? t('Zablokovat? Dopisovatel ti už nebude moct psát ani poslat novou žádost.', "Block? This pen pal won't be able to write to you or ask again.")
      : t('Ukončit dopisování? Dopisy zůstanou, ale psát už si nebudete.', 'End the pen-pal link? Letters stay, but you will not write any more.');
    if (!confirm(q)) return;
    await fetch(`/api/penpals/${linkId}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action }) });
    await load();
  }

  if (error) {
    return <div className="py-16 text-center"><p className="mb-4 text-red-500">{error}</p><Link href="/dashboard/penpals"><Button variant="outline"><ArrowLeft className="mr-2 h-4 w-4" />{t('Zpět', 'Back')}</Button></Link></div>;
  }
  if (!letters) return <div className="flex h-64 items-center justify-center"><div className="h-8 w-8 animate-spin rounded-full border-b-2 border-blue-600" /></div>;

  const fmt = (iso: string) => new Date(iso).toLocaleString(intl, { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' });
  const offApp = hasOffAppContact(text);

  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Link href="/dashboard/penpals"><Button variant="ghost" size="sm"><ArrowLeft className="mr-1 h-4 w-4" />{t('Dopisování', 'Pen pals')}</Button></Link>
        <div className="flex gap-1">
          {status === 'accepted' && <Button variant="ghost" size="sm" className="text-gray-500" onClick={() => act('end')}>{t('Ukončit', 'End')}</Button>}
          <Button variant="ghost" size="sm" className="text-gray-500" onClick={() => act('block')}><Ban className="mr-1 h-4 w-4" />{t('Zablokovat', 'Block')}</Button>
          <Button variant="ghost" size="sm" className="text-red-500" onClick={() => report()}><Flag className="mr-1 h-4 w-4" />{t('Nahlásit', 'Report')}</Button>
        </div>
      </div>

      {other && (
        <h1 className="text-2xl font-bold text-gray-900">
          <span className="mr-2" aria-hidden>{other.country ? flag(other.country) : '🌍'}</span>{other.first_name}
          <span className="ml-2 text-sm font-normal text-gray-500">{[other.country && countryName(other.country, intl), other.age_group && t(AGE_GROUP_LABEL[other.age_group])].filter(Boolean).join(' · ')}</span>
        </h1>
      )}

      {letters.length === 0 && (
        <p className="rounded-lg bg-sky-50 p-4 text-sm text-sky-900">
          {t('Napiš první dopis! Třeba kde bydlíš, co tě baví, jak vypadá tvůj den nebo co se teď učíš. A zeptej se na něco i dopisovatele 🙂',
            'Write the first letter! Maybe where you live, what you enjoy, what your day looks like or what you are learning. And ask your pen pal something too 🙂')}
        </p>
      )}

      <div className="space-y-4">
        {letters.map(l => (
          <div key={l.id} className={`relative rounded-xl border p-5 shadow-sm ${l.mine ? 'ml-8 border-sky-200 bg-sky-50' : 'mr-8 border-amber-200'}`}
            style={l.mine ? undefined : { background: 'repeating-linear-gradient(#fffdf5, #fffdf5 27px, #f1e8cf 28px)' }}>
            <p className="mb-2 text-xs text-gray-500">{l.mine ? t('Můj dopis', 'My letter') : other?.first_name} · {fmt(l.created_at)}</p>
            <p className="whitespace-pre-line text-[15px] leading-7 text-gray-800">{l.body}</p>
            {!l.mine && (
              <button type="button" onClick={() => report(l.id)} className="absolute right-3 top-3 text-gray-300 hover:text-red-500" title={t('Nahlásit tento dopis', 'Report this letter')} aria-label={t('Nahlásit tento dopis', 'Report this letter')}>
                <Flag className="h-4 w-4" />
              </button>
            )}
          </div>
        ))}
      </div>

      {status === 'accepted' ? (
        <div className="rounded-xl border bg-white p-4 shadow-sm">
          <textarea value={text} onChange={e => setText(e.target.value.slice(0, LETTER_MAX_LEN))} rows={7}
            className="w-full resize-y rounded-md border border-input bg-background px-3 py-2 text-[15px] leading-7"
            placeholder={t('Milý/á…', 'Dear…')} />
          <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
            <p className={`text-xs ${offApp ? 'text-red-600' : 'text-gray-400'}`}>
              {offApp
                ? t('Telefon, e-mail, odkazy ani jiné aplikace do dopisu nepatří — pište si jen tady.', "Phone numbers, e-mails, links or other apps don't belong in a letter — only write to each other here.")
                : `${text.length}/${LETTER_MAX_LEN} · ${t('rozepsaný dopis se průběžně ukládá', 'your draft is saved as you type')}`}
            </p>
            <Button onClick={send} disabled={sending || !text.trim() || offApp}><Send className="mr-1.5 h-4 w-4" />{sending ? t('Posílám…', 'Sending…') : t('Odeslat dopis', 'Send letter')}</Button>
          </div>
          {note && <p className={`mt-2 text-sm ${note.ok ? 'text-green-700' : 'text-red-600'}`}>{note.text}</p>}
        </div>
      ) : (
        <p className="text-center text-sm text-gray-500">{status === 'blocked' ? t('Tento dopisovatel je zablokovaný.', 'This pen pal is blocked.') : t('Dopisování skončilo.', 'This pen-pal link has ended.')}</p>
      )}
    </div>
  );
}
