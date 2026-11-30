import type { L10n } from '@/lib/i18n';
import type { Visibility } from '@/lib/visibility';

/**
 * Zájmy a koníčky v profilu. Nabídka má pevná id (ukládají se), takže se dá jednou hledat
 * kamarády se společnými zájmy napříč jazyky. Vlastní zájmy jsou krátký text.
 */
export interface Interest { id: string; emoji: string; label: L10n }
export interface InterestGroup { id: string; label: L10n; items: Interest[] }

const i = (id: string, emoji: string, cs: string, en: string): Interest => ({ id, emoji, label: { cs, en } });

export const INTEREST_GROUPS: InterestGroup[] = [
  { id: 'nature', label: { cs: 'Příroda a zvířata', en: 'Nature and animals' }, items: [
    i('animals', '🐾', 'Zvířata', 'Animals'), i('horses', '🐴', 'Koně', 'Horses'), i('dogs', '🐶', 'Psi', 'Dogs'),
    i('cats', '🐱', 'Kočky', 'Cats'), i('insects', '🐞', 'Hmyz a broučci', 'Insects and bugs'), i('plants', '🌱', 'Rostliny a zahrada', 'Plants and gardening'),
    i('outdoors', '🏕️', 'Výlety do přírody', 'Outdoor trips'), i('ocean', '🐠', 'Moře a oceány', 'Seas and oceans'),
  ] },
  { id: 'sport', label: { cs: 'Sport a pohyb', en: 'Sport and movement' }, items: [
    i('football', '⚽', 'Fotbal', 'Football'), i('swimming', '🏊', 'Plavání', 'Swimming'), i('cycling', '🚲', 'Kolo', 'Cycling'),
    i('dance', '💃', 'Tanec', 'Dance'), i('gymnastics', '🤸', 'Gymnastika', 'Gymnastics'), i('climbing', '🧗', 'Lezení', 'Climbing'),
    i('martial', '🥋', 'Bojová umění', 'Martial arts'), i('winter', '⛷️', 'Zimní sporty', 'Winter sports'),
  ] },
  { id: 'arts', label: { cs: 'Umění a tvoření', en: 'Arts and making' }, items: [
    i('drawing', '🎨', 'Malování a kreslení', 'Painting and drawing'), i('crafts', '✂️', 'Tvoření a ruční práce', 'Crafts'),
    i('photo', '📷', 'Focení', 'Photography'), i('theatre', '🎭', 'Divadlo', 'Theatre'), i('writing', '✍️', 'Psaní příběhů', 'Writing stories'),
    i('film', '🎬', 'Natáčení videí', 'Making videos'), i('sewing', '🧵', 'Šití a pletení', 'Sewing and knitting'),
  ] },
  { id: 'music', label: { cs: 'Hudba', en: 'Music' }, items: [
    i('singing', '🎤', 'Zpěv', 'Singing'), i('piano', '🎹', 'Klavír', 'Piano'), i('guitar', '🎸', 'Kytara', 'Guitar'),
    i('violin', '🎻', 'Housle', 'Violin'), i('drums', '🥁', 'Bubny', 'Drums'), i('listening', '🎧', 'Poslech hudby', 'Listening to music'),
  ] },
  { id: 'science', label: { cs: 'Věda a technika', en: 'Science and technology' }, items: [
    i('space', '🔭', 'Vesmír', 'Space'), i('dinosaurs', '🦕', 'Dinosauři', 'Dinosaurs'), i('experiments', '🧪', 'Pokusy', 'Experiments'),
    i('maths', '🔢', 'Matematika a hádanky', 'Maths and puzzles'), i('coding', '💻', 'Programování', 'Coding'), i('robots', '🤖', 'Roboti', 'Robots'),
    i('lego', '🧱', 'Lego a stavění', 'Lego and building'), i('history', '🏰', 'Historie', 'History'),
  ] },
  { id: 'world', label: { cs: 'Svět a jazyky', en: 'World and languages' }, items: [
    i('languages', '🗣️', 'Cizí jazyky', 'Foreign languages'), i('travel', '✈️', 'Cestování', 'Travel'), i('geography', '🗺️', 'Země a mapy', 'Countries and maps'),
    i('cultures', '🌍', 'Jiné kultury', 'Other cultures'), i('penpals', '💌', 'Dopisování', 'Pen pals'),
  ] },
  { id: 'home', label: { cs: 'Doma a ve volném čase', en: 'At home and free time' }, items: [
    i('reading', '📚', 'Čtení', 'Reading'), i('cooking', '🧁', 'Vaření a pečení', 'Cooking and baking'), i('boardgames', '🎲', 'Deskové hry', 'Board games'),
    i('chess', '♟️', 'Šachy', 'Chess'), i('videogames', '🎮', 'Počítačové hry', 'Video games'), i('collecting', '🪙', 'Sbírání', 'Collecting'),
  ] },
];

export const INTERESTS: Interest[] = INTEREST_GROUPS.flatMap(g => g.items);
const BY_ID = new Map(INTERESTS.map(x => [x.id, x]));
export const interestById = (id: string) => BY_ID.get(id);

export const MAX_INTERESTS = 15;
export const MAX_CUSTOM = 5;
export const CUSTOM_MAX_LEN = 30;
export const ABOUT_MAX_LEN = 300;

/** Who may see the profile — like pages, but without "selected people". */
export const PROFILE_LEVELS: Visibility[] = ['private', 'teachers', 'friends', 'shared'];

export interface Profile {
  interests: string[];   // ids from the catalogue
  custom: string[];      // own interests, short text
  about: string;         // "Něco o mně"
  visibility: Visibility;
}

export const EMPTY_PROFILE: Profile = { interests: [], custom: [], about: '', visibility: 'friends' };

/** Phone numbers, e-mails and links do not belong in a child's profile. */
export function containsContact(text: string): boolean {
  return /[\w.+-]+@[\w-]+\.[\w.]+/.test(text)          // e-mail
    || /(\+?\d[\s\-./]?){7,}/.test(text)                // phone-like digit runs
    || /(https?:\/\/|www\.)\S+/i.test(text);            // links
}
