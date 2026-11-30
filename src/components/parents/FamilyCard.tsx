'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { Users, KeyRound, Copy, Check } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { useLocale } from '@/components/LocaleProvider';
import { VISIBILITY, VISIBILITY_LEVELS } from '@/lib/visibility';
import type { ParentalSettings } from '@/lib/parental';

interface LinkInfo {
  available: boolean;
  code?: string | null;
  expires?: string | null;
  guardians?: { id: string; name: string }[];
  settings?: ParentalSettings;
}

/**
 * Settings → "Family": a child connects a parent with a one-time code; anyone can mark
 * their account as a parent account to get "My children".
 */
export function FamilyCard({ isParent, onParentChange }: { isParent: boolean; onParentChange: (v: boolean) => void }) {
  const { t, intl } = useLocale();
  const [info, setInfo] = useState<LinkInfo | null>(null);
  const [creating, setCreating] = useState(false);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    const res = await fetch('/api/guardian/link', { cache: 'no-store' });
    setInfo(res.ok ? await res.json() as LinkInfo : { available: false });
  }, []);
  useEffect(() => { load(); }, [load]);

  async function createCode() {
    setCreating(true);
    setError(null);
    const res = await fetch('/api/guardian/link', { method: 'POST' });
    const json = await res.json().catch(() => ({})) as { code?: string; expires?: string; message?: string };
    if (res.ok) setInfo(prev => ({ ...(prev ?? { available: true }), code: json.code, expires: json.expires }));
    else setError(json.message ?? t('Kód se nepodařilo vytvořit.', 'Could not create the code.'));
    setCreating(false);
  }

  async function toggleParent(v: boolean) {
    const res = await fetch('/api/student', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ is_parent: v }) });
    if (res.ok) onParentChange(v);
  }

  if (!info?.available) return null;
  const restricted = info.settings && (info.settings.friend_approval || info.settings.allowed_visibility.length < VISIBILITY_LEVELS.length);

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2"><Users className="h-5 w-5" />{t('Rodina', 'Family')}</CardTitle>
        <CardDescription>{t('Propojení s rodičem a rodičovský účet', 'Connecting a parent, and parent accounts')}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-5">
        <div>
          <p className="mb-1 flex items-center gap-1.5 text-sm font-semibold text-gray-800"><KeyRound className="h-4 w-4" />{t('Propojit svého rodiče', 'Connect your parent')}</p>
          <p className="mb-2 text-xs text-gray-500">
            {t('Vytvoř rodičovský kód a dej ho rodiči. Ten ho zadá u sebe v „Moje děti“. Kód platí 24 hodin a jde použít jen jednou.',
              'Create a parent code and give it to your parent, who types it in under "My children". The code is valid for 24 hours and works once.')}
          </p>
          {info.code ? (
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-mono text-xl font-bold tracking-wider text-indigo-700 select-all">{info.code}</span>
              <Button size="sm" variant="outline" onClick={() => navigator.clipboard?.writeText(info.code!).then(() => { setCopied(true); setTimeout(() => setCopied(false), 1500); }).catch(() => {})}>
                {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
              </Button>
              {info.expires && <span className="text-xs text-gray-500">{t('platí do', 'valid until')} {new Date(info.expires).toLocaleString(intl, { day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit' })}</span>}
            </div>
          ) : (
            <Button size="sm" variant="outline" onClick={createCode} disabled={creating}>{creating ? t('Vytvářím…', 'Creating…') : t('Vytvořit rodičovský kód', 'Create a parent code')}</Button>
          )}
          {error && <p className="mt-1 text-xs text-red-600">{error}</p>}

          {(info.guardians?.length ?? 0) > 0 && (
            <div className="mt-3 rounded-lg bg-indigo-50 p-3 text-sm">
              <p className="text-indigo-900">{t('Propojení rodiče', 'Connected parents')}: <strong>{info.guardians!.map(g => g.name).join(', ')}</strong></p>
              {restricted && (
                <ul className="mt-1.5 space-y-0.5 text-xs text-indigo-800">
                  {info.settings!.friend_approval && <li>• {t('Nová přátelství schvaluje rodič.', 'A parent approves new friendships.')}</li>}
                  {info.settings!.allowed_visibility.length < VISIBILITY_LEVELS.length && (
                    <li>• {t('Stránky smíš ukazovat jen takto', 'You may show pages only like this')}: {info.settings!.allowed_visibility.map(l => `${VISIBILITY[l].emoji} ${t(VISIBILITY[l].label)}`).join(', ')}</li>
                  )}
                </ul>
              )}
            </div>
          )}
        </div>

        <label className="flex cursor-pointer items-start gap-2 border-t pt-4 text-sm">
          <input type="checkbox" className="mt-0.5 h-4 w-4 accent-indigo-600" checked={isParent} onChange={e => toggleParent(e.target.checked)} />
          <span>
            <strong>{t('Jsem rodič', 'I am a parent')}</strong>
            <span className="block text-xs text-gray-500">
              {t('V menu se objeví „Moje děti“ — uvidíte tam portfolio a přátele svých dětí a nastavíte rodičovská pravidla.', '"My children" appears in the menu — you will see your children\'s portfolios and friends there and set parental rules.')}
              {isParent && <> <Link href="/dashboard/children" className="font-medium text-indigo-700 underline">{t('Otevřít Moje děti', 'Open My children')}</Link></>}
            </span>
          </span>
        </label>
      </CardContent>
    </Card>
  );
}
