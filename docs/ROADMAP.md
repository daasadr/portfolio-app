# Plány a vize

Portfolio Paradise vzniklo pro děti, které se vzdělávají doma (individuální vzdělávání), a jejich rodiny.
Tento dokument shrnuje, kam chceme projekt posouvat. Hotové věci jsou v [README](../README.md).

## Velká vize: spolužáci z celého světa 🌍

Děti na domácím vzdělávání často nemají spolužáky. Chceme, aby jimi mohly být navzájem: každé dítě,
které se zapojí, má za spolužáky všechny ostatní zapojené děti na domácím vzdělávání, ať žijí ve stejném
městě, nebo na druhém konci světa.

Základem je **jazyková a kulturní výměna** mezi dětmi na domácím vzdělávání. Děti si mohou psát, vyprávět
si o místě, kde žijí, o svém jazyce, zvycích, přírodě, jídle, o tom, co se zrovna učí, a tím se navzájem
vzdělávat. Klasická výměna dopisních přátel, jen hlavně mezi dětmi vzdělávanými doma.

Dvojjazyčná aplikace (česky / anglicky, od listopadu 2026) je prvním krokem: odstraňuje jazykovou bariéru
pro zahraniční rodiny.

### Co už stojí (listopad 2026)

- **Přátelé** přes kód přítele a **5 úrovní viditelnosti stránek** (🔒 🎓 👫 👤 🔗). Dopisování a burza
  kontaktů na tom můžou stavět: „přítel“ je už teď obecné spojení dvou uživatelů.
- **Novinky 🔔** a **reakce 👍 ❤️ ⭐ 🏅** fungují pro každého, kdo stránku smí vidět.
- **Komunita**: organizace a skupiny.

### Rodičovský účet a rodičovská nastavení ✅ (listopad 2026)

Hotové: účet rodiče, propojení s dítětem jednorázovým kódem, náhled na portfolio a přátele dítěte,
schvalování nových přátel a povolené úrovně viditelnosti (vynucuje server). Zbývá z původního plánu:
souhlas rodiče s účastí v burze kontaktů a dopisování — přibude spolu s nimi.

Původní zadání:

Nový typ účtu **rodič** (rodič může být zároveň učitelem; „učitele“ časem budou používat i učitelé ze škol):
- rodič je propojený se svým dítětem a vidí jeho sdílené části portfolia jako učitel;
- **rodičovská nastavení** dítěte, např.:
  - schvalování nových přátel (přátelství pak čeká, než ho rodič potvrdí — kolekce `friendships` má
    na to připravený stav),
  - které úrovně viditelnosti smí dítě použít (např. zakázat 🔗 odkaz),
  - zda se dítě smí zapojit do burzy kontaktů a dopisování se zahraničím;
- přehled pro rodiče: s kým je dítě v kontaktu.

### Profil: zájmy a koníčky ✅ (listopad 2026)

Hotové: nabídka ~45 zájmů ve skupinách (pevná id, takže fungují napříč jazyky), až 5 vlastních,
„Něco o mně“, výběr kdo profil uvidí, zvýraznění společných zájmů u přátel, ochrana proti
zveřejnění telefonu/e-mailu/odkazu. Dál: hledání kamarádů podle zájmů ve skupinách a v burze kontaktů.

Původní zadání:

Žák si do profilu napíše zájmy a koníčky (štítky jako 🐴 koně, 🎨 malování, ⚽ fotbal, 🔭 vesmír) a vybere,
kdo je uvidí (stejné úrovně jako u stránek). Ve skupinách a později v burze kontaktů pomůžou najít
kamarády se společnými zájmy.

### Burza kontaktů a dopisování ✅ (listopad 2026)

Hotové: burza pro dětské účty (učitelé a rodiče ne), stejná věková skupina, řazení podle společných zájmů
a jazyků, jen křestní jméno; dopisy (ne chat, max 5 denně jednomu dopisovateli, 3 nové žádosti denně),
filtr kontaktů a jiných aplikací, nahlásit (s kopií dopisu) / zablokovat / ukončit; rodič vidí s kým a může
dopisování vypnout (rozhodnutí uživatelky: zapojit se může kdokoli, dopisy vidí jen děti).
Dál: pomoc s překladem dopisů, obrázky/kresby v dopisech, výměnné projekty („Moje město“),
přehled nahlášení přímo v aplikaci pro správce.

### Plánované části

1. **Burza kontaktů.** Kdo by si rád psal s jiným dítětem na domácím vzdělávání, přihlásí se.
   - Krátký profil: křestní jméno nebo přezdívka, věk (rozmezí), země, jazyky, které umí nebo se učí, a zájmy.
   - Filtry: stejná země, nebo naopak jiná země, jazyk, který si chce procvičit, věková skupina, společné zájmy.
   - Účast je dobrovolná a jde kdykoli zrušit.
2. **Soukromé zprávy** mezi propojenými dětmi.
3. **Výměnné projekty.** Například „Moje město“, „Co jíme k snídani“, „Svátky u nás doma“: obě děti
   vytvoří stránku portfolia na stejné téma a vymění si je. Navazuje to na stávající sdílení stránek.
4. **Reakce mezi dětmi.** Ocenění stránek 👍 ❤️ ⭐ 🏅 už funguje pro propojené učitele a je
   připravené i pro propojení mezi žáky a pro komunity. Reagovat smí vždy jen ten, kdo stránku smí vidět.
5. **Novinky pro všechny.** Zvoneček 🔔 teď hlásí učiteli nové a upravené sdílené stránky žáků.
   Je postavený obecně („stránky, které smím vidět a ještě jsem je neviděl/a“), takže pro komunitu
   a propojení mezi žáky stačí doplnit další zdroj stránek v `src/lib/news-server.ts` a stránku,
   kde si žák cizí stránku přečte.
6. Další nápady k rozvážení: společné výzvy pro děti z různých zemí (jako bobříci), skupinové
   „třídy“ podle zájmů, pomoc s překladem zpráv.

### Zásady, bez kterých to nespustíme

Jde o komunikaci dětí s cizími lidmi. Bezpečnost má přednost před pohodlím:

- **Rodič dává souhlas.** Zapojení do burzy i každé nové propojení potvrzuje rodič nebo zákonný
  zástupce. Rodič má přehled, s kým dítě komunikuje.
- **Žádné osobní údaje navenek.** Profil v burze neukazuje příjmení, e-mail, adresu, školu ani fotku
  obličeje. Aplikace upozorní, když dítě do zprávy píše telefon, adresu nebo e-mail.
- **Věkové skupiny.** Děti si mohou psát jen s dětmi podobného věku, dospělí účty (učitelé) se do burzy
  pro děti nezapojují.
- **Nahlásit a zablokovat** jde jedním kliknutím u každé konverzace. Hlášení vyřizuje správce.
- **Moderace a ochrana.** Ověřování nových účtů v burze, limity na počet nových kontaktů, filtr
  nevhodného obsahu.
- **GDPR pro děti z více zemí.** Před spuštěním aktualizovat zásady ochrany osobních údajů (nová data:
  profil v burze, zprávy) a promyslet věkové hranice souhlasu v různých zemích EU i mimo ni.
- Technicky: zprávy a kontakty jen přes serverové API (jako čtenářský deník), nikdy přímým
  přístupem k databázi z prohlížeče.

Postup: nejdřív burza kontaktů a výměna stránek portfolia (bez volného psaní), potom zprávy pro
propojené děti se souhlasem rodičů, nakonec další funkce podle zpětné vazby.

## Menší plány a nápady

- **Tlačítko pro zpětnou vazbu** přímo v aplikaci. Aplikace se šíří mezi rodinami na domácím
  vzdělávání a jejich postřehy jsou nejcennější vodítko.
- **Zálohy** databáze a nahraných souborů (pravidelné, mimo server) a otestovaná obnova.
- **Limity nahrávání v Directusu:** `FILES_MAX_UPLOAD_SIZE`, `FILES_MIME_TYPE_ALLOW_LIST`, `RATE_LIMITER_ENABLED`.
- **Ukládání portfolia přes serverové API** (jako čtenářský deník), aby aplikace nezávisela na
  oprávněních role Student v Directusu.
- **Snapshot schématu Directusu** (`npx directus schema snapshot`) uložený v repozitáři, aby šla nová
  instalace postavit jedním příkazem. Staré instalační skripty už všechny kolekce nevytvoří.
- Další bobříci a další úrovně odznaků za aktivitu.
- Původně plánované: strukturované šablony stránek, podkategorie, řazení přetažením, vyhledávání.
