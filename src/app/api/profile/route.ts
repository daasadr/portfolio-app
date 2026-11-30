import { NextRequest, NextResponse } from 'next/server';
import { getStudentId } from '@/lib/reading-diary-server';
import { checkProfileInput, profileSupported, readProfile, saveProfile } from '@/lib/profile-server';
import { visibilityAllowed } from '@/lib/guardian-server';
import { EMPTY_PROFILE } from '@/lib/interests';
import { requestT } from '@/lib/i18n-server';

// GET /api/profile — my interests, hobbies and "about me"
export async function GET(request: NextRequest) {
  const t = requestT(request);
  const me = await getStudentId(request);
  if (!me) return NextResponse.json({ message: t('Neautorizováno', 'Unauthorised') }, { status: 401 });
  if (!(await profileSupported())) return NextResponse.json({ available: false, profile: EMPTY_PROFILE });
  return NextResponse.json({ available: true, profile: await readProfile(me) }, { headers: { 'Cache-Control': 'no-store' } });
}

// PUT /api/profile { interests, custom, about, visibility }
export async function PUT(request: NextRequest) {
  const t = requestT(request);
  const me = await getStudentId(request);
  if (!me) return NextResponse.json({ message: t('Neautorizováno', 'Unauthorised') }, { status: 401 });
  if (!(await profileSupported())) {
    return NextResponse.json({ message: t('Profil zatím nejde uložit na server.', 'The profile cannot be saved on the server yet.') }, { status: 503 });
  }

  const check = checkProfileInput(await request.json().catch(() => null));
  if (!check.ok) {
    const message = {
      too_many: t('Moc položek — vyber nejvýš 15 zájmů a 5 vlastních.', 'Too many items — pick at most 15 interests and 5 of your own.'),
      too_long: t('Text je moc dlouhý.', 'The text is too long.'),
      contact: t('Do profilu nepiš telefon, e-mail ani odkazy — tak tě ochráníme před cizími lidmi.', "Please don't put a phone number, e-mail or links in your profile — it keeps you safe from strangers."),
      level: t('Neplatné nastavení, kdo profil uvidí.', 'Invalid setting for who can see the profile.'),
    }[check.reason];
    return NextResponse.json({ message }, { status: 400 });
  }
  if (!(await visibilityAllowed(me, check.profile.visibility))) {
    return NextResponse.json({ message: t('Tuhle viditelnost ti rodič nepovolil.', "Your parent hasn't allowed this visibility.") }, { status: 403 });
  }
  if (!(await saveProfile(me, check.profile))) return NextResponse.json({ message: t('Profil se nepodařilo uložit.', 'Could not save your profile.') }, { status: 502 });
  return NextResponse.json({ profile: check.profile });
}
