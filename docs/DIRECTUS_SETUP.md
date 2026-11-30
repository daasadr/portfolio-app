# Nastavení Directusu

Portfolio Paradise používá **Directus 11** jako backend. Directus běží zvlášť (na serveru na portu 8058,
jen pro `127.0.0.1`; zvenku je zavřený, viz Bezpečnost serveru) a aplikace s ním mluví dvěma způsoby:

1. **Přes proxy `/api/directus/...`**: prohlížeč žáka posílá požadavky s jeho přihlášením. Proxy pustí
   jen kolekce označené „proxy“ a sama omezí čtení, úpravy i mazání na vlastní záznamy žáka. Navíc platí
   **oprávnění role Student** v Directusu.
2. **Přes vlastní API routy s admin tokenem** (`DIRECTUS_ADMIN_TOKEN`): server sám ověří, kdo je
   přihlášený, a `student_id` doplní z přihlášení. Tady se oprávnění role Student neuplatní.

## Admin token

Directus → **Settings → Users** → uživatel s rolí Administrator → pole **Token** → vygenerovat a uložit.
Token patří do `.env` jako `DIRECTUS_ADMIN_TOKEN`. Nikdy ho nedávej do proměnné začínající `NEXT_PUBLIC_`.

## Kolekce

| Kolekce | Co obsahuje | Přístup |
|---|---|---|
| `students` | Profil žáka/učitele (jméno, e-mail, role, bezpečnostní otázka) | server |
| `portfolio_pages` | Stránky portfolia | proxy |
| `categories` | Kategorie portfolia | proxy |
| `personal_goals` | Osobní cíle | proxy |
| `dreams`, `dreams_directus_files` | Sny a jejich obrázky | proxy |
| `dream_board_items` | Rozmístění obrázků na nástěnce snů | proxy |
| `calendar_entries` | Kalendář | proxy |
| `shared_links` | Sdílecí odkazy | proxy |
| `directus_files` | Nahrané obrázky a přílohy | proxy (nahrání), čtení přes `/api/asset/[id]` |
| `page_templates` | Šablony stránek (zatím se nepoužívají) | — |
| `reading_diary` | Čtenářský deník | server |
| `user_badges` | Průběh bobříků | server |
| `student_connections` | Propojení žák–učitel | server |
| `page_shares` | Sdílení stránky jinému uživateli | server |
| `page_reactions` | Reakce 👍 ❤️ ⭐ 🏅 na stránky portfolia | server |
| `page_views` | Kdo už viděl kterou sdílenou stránku (Novinky 🔔) | server |
| `friendships` | Žádosti o přátelství a přátelé | server |
| `guardianships` | Rodiče a jejich děti | server |
| `penpals`, `letters` | Dopisovatelé a jejich dopisy | server |
| `penpal_reports` | Nahlášení dopisovatelů — **správce je prochází v administraci** | server |
| `organisations`, `organisation_members`, `groups`, `group_members` | Komunita | server |

Odznaky za aktivitu žádnou kolekci nemají, počítají se z ostatních dat.

### Nová instalace

Starší skripty `directus-setup.js`, `directus-setup-full.js` a `directus-seed.js` **nevytvoří všechny
kolekce**, které aplikace dnes používá (chybí např. bobříci, propojení, komunita, nástěnka snů). Produkční
schéma je proto jediný úplný zdroj. Pro novou instalaci doporučujeme z produkce udělat snapshot schématu
(`npx directus schema snapshot ./schema.yaml`) a na novém serveru ho použít (`npx directus schema apply`).

Doplňující skripty pro novější části (opakované spuštění nevadí, co existuje, přeskočí):

```bash
# Čtenářský deník (kolekce reading_diary)
docker run --rm --network host -v "$PWD":/app -w /app node:22-alpine node directus-setup-reading-diary.mjs
# Vlastní bezpečnostní otázka (pole students.security_question_text)
docker run --rm --network host -v "$PWD":/app -w /app node:22-alpine node directus-setup-custom-question.mjs
# Reakce na stránky (kolekce page_reactions)
docker run --rm --network host -v "$PWD":/app -w /app node:22-alpine node directus-setup-reactions.mjs
# Novinky (kolekce page_views)
docker run --rm --network host -v "$PWD":/app -w /app node:22-alpine node directus-setup-news.mjs
# Osobní nastavení, např. styl nástěnky snů (pole students.preferences)
docker run --rm --network host -v "$PWD":/app -w /app node:22-alpine node directus-setup-preferences.mjs
# Přátelé: kód přítele, kolekce friendships a nové úrovně viditelnosti stránek
docker run --rm --network host -v "$PWD":/app -w /app node:22-alpine node directus-setup-friends.mjs
# Rodiče: rodičovský účet, propojení s dítětem, schvalování přátel (po friends a preferences)
docker run --rm --network host -v "$PWD":/app -w /app node:22-alpine node directus-setup-parents.mjs
# Profil: zájmy, koníčky a „Něco o mně“ (pole students.profile)
docker run --rm --network host -v "$PWD":/app -w /app node:22-alpine node directus-setup-profile.mjs
# Dopisování: profil v burze, dvojice dopisovatelů, dopisy, nahlášení
docker run --rm --network host -v "$PWD":/app -w /app node:22-alpine node directus-setup-penpals.mjs
# Komunita: organizace, skupiny a jejich členové (zkontroluje a doplní, co chybí)
docker run --rm --network host -v "$PWD":/app -w /app node:22-alpine node directus-setup-community.mjs
```

> **Pozor na chybějící pole.** Když aplikace pošle pole, které v kolekci neexistuje, Directus ho
> **u administrátora tiše ignoruje**, ale **žákovi vrátí chybu** „kolekce neexistuje nebo k ní nemáte
> přístup“. Učitelský účet s administrátorskou rolí pak funguje a žákovský ne. Při podobné chybě nejdřív
> porovnej pole, která aplikace posílá, se seznamem polí kolekce:
> `curl -s -H "Authorization: Bearer $DIRECTUS_ADMIN_TOKEN" "$DIRECTUS_URL/fields/<kolekce>" | grep -o '"field":"[^"]*"'`

## Role Student a její oprávnění

Directus 11 přiděluje oprávnění přes **Access Policies**. Nastavení: **Settings → Access Policies → Student**
a v **Settings → User Roles → Student** musí být tato policy připojená. ID role patří do
`DIRECTUS_STUDENT_ROLE_ID`, nové registrace ji dostanou automaticky. **App Access** (přístup do
administrace Directusu) má být u role Student **vypnutý**.

Policy potřebuje jen kolekce, ke kterým se jde přes proxy, a vždy jen vlastní záznamy:

| Kolekce | Create | Read | Update | Delete | Filtr „vlastní“ |
|---|---|---|---|---|---|
| `portfolio_pages` | ✅ | vlastní | vlastní | vlastní | `student_id.user_id = $CURRENT_USER` |
| `categories` | ✅ | vlastní | vlastní | vlastní | `student_id.user_id = $CURRENT_USER` |
| `personal_goals` | ✅ | vlastní | vlastní | vlastní | `student_id.user_id = $CURRENT_USER` |
| `dreams` | ✅ | vlastní | vlastní | vlastní | `student_id.user_id = $CURRENT_USER` |
| `dreams_directus_files` | ✅ | ✅ | ✅ | ✅ | vazební tabulka, zapisuje se spolu se snem |
| `dream_board_items` | ✅ | vlastní | vlastní | vlastní | `student_id.user_id = $CURRENT_USER` |
| `calendar_entries` | ✅ | vlastní | vlastní | vlastní | `student_id.user_id = $CURRENT_USER` |
| `shared_links` | ✅ | vlastní | vlastní | vlastní | `student_id.user_id = $CURRENT_USER` |
| `directus_files` | ✅ | vlastní | ❌ | ❌ | `uploaded_by = $CURRENT_USER` |

**Kolekce spravované serverem** (`students`, `reading_diary`, `user_badges`, `student_connections`,
`page_shares`, `page_reactions`, `page_views`, `friendships`, `guardianships`, `penpals`, `letters`,
`penpal_reports`, komunita) **roli Student nepotřebují vůbec**. Proxy je do prohlížeče nepustí, takže
oprávnění na ně nic nepřidávají. Doporučujeme je z policy odebrat, aby žák neměl přístup navíc, kdyby
se Directus někdy omylem dostal ven.

## Bezpečnost serveru

### Automatická kontrola a oprava policy Student

```bash
# jen kontrola — nic nemění
docker run --rm --network host -v "$PWD":/app -w /app node:22-alpine node directus-secure-student-policy.mjs
# oprava (nejdřív uloží zálohu directus-student-policy-backup-….json)
docker run --rm --network host -v "$PWD":/app -w /app node:22-alpine node directus-secure-student-policy.mjs --fix
# návrat ze zálohy, kdyby něco nefungovalo
docker run --rm --network host -v "$PWD":/app -w /app node:22-alpine node directus-secure-student-policy.mjs --restore directus-student-policy-backup-….json
```

Skript nastaví u kolekcí aplikace „jen vlastní záznamy“, odebere přístup ke kolekcím, které obsluhuje
server, a vypne žákům App Access. Systémových kolekcí (kromě `directus_files`) se nedotkne.

### Aplikace mluví s Directusem jen uvnitř serveru

V `.env` aplikace má být `DIRECTUS_URL=http://localhost:8058` (kontejner běží v síti `host`). Prohlížeč
s Directusem nemluví nikdy — vše jde přes server aplikace — takže veřejná adresa Directusu potřeba není.

- **Directus je zvenku zavřený** (od 30. 11. 2026). Blok `api.portfolioparadise.eu` v nginx
  (`/etc/nginx/sites-available/portfolioparadise`) vrací 403; záloha původní verze je
  `/root/portfolioparadise.nginx.zaloha`. SSH na veřejné IP je také zavřené — na server se chodí přes
  **Tailscale**.
- **Administrace Directusu** přes SSH tunel z vlastního počítače (Tailscale musí běžet):
  `ssh -L 8058:localhost:8058 dasauser@box-4h2q.taildafd82.ts.net`, pak v prohlížeči
  `http://localhost:8058/admin`. Okno se SSH nechte otevřené, dokud administraci používáte.
- Aplikace mluví s Directusem jen přes `DIRECTUS_URL=http://localhost:8058`. Veřejnou adresu nepotřebuje;
  `PUBLIC_URL` v nastavení Directusu může zůstat (slouží jen pro odkazy).
- Proxy aplikace (`/api/directus`) vlastnictví hlídá sama (čtení, úpravy, mazání i soubory), takže žák cizí
  data nevidí ani při chybně nastavené policy. Policy Student je navíc zúžená skriptem
  `directus-secure-student-policy.mjs`. U kolekcí aplikace (portfolio, cíle, sny…) zatím chybí vazba
  `student_id` → `students`, takže filtr „jen vlastní“ v Directusu nastavit nejde — to je druhá pojistka
  na později, první (proxy + zavřený Directus) platí.
- Porty Directusu (8058) a aplikace (3004) jsou dostupné jen z `localhost`.
- Doporučené proměnné Directusu: `FILES_MAX_UPLOAD_SIZE` (např. `30mb`, aplikace víc nedovolí),
  `FILES_MIME_TYPE_ALLOW_LIST` (obrázky, video, zvuk, PDF a kancelářské dokumenty) a `RATE_LIMITER_ENABLED=true`.
- Pravidelné zálohy databáze i složky s nahranými soubory, uložené mimo server.

## Řešení problémů

| Příznak | Příčina |
|---|---|
| Žákovi nejde uložit, učiteli ano | Chybí pole v kolekci (viz výše), nebo chybí oprávnění v policy Student |
| Všechno selhává jen u jednoho účtu | Uživatel nemá roli Student (Settings → Users → Role) |
| Server API vrací 401/500 | Neplatný nebo chybějící `DIRECTUS_ADMIN_TOKEN` |
| Nahrání souboru selže | `directus_files` bez Create v policy, nebo limit `FILES_MAX_UPLOAD_SIZE` |
