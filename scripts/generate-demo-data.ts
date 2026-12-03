/**
 * Writes demo/public/data-10k.json, the 10,000-row pipeline the demo adds 1,000 rows at a time.
 *
 *   rows 1–30     the hand-written projects from demo/data.ts, unchanged
 *   rows 31–190   10 projects in each of 16 languages and writing systems
 *   the rest      Faker projects from Latin-script locales, with English country names
 *
 * Seeded: running it again writes the same file. `npm run demo:data`
 */
import { writeFileSync } from 'node:fs';
import {
  ar,
  base,
  dv,
  el,
  en,
  es,
  fa,
  Faker,
  fakerCS_CZ,
  fakerDA,
  fakerDE,
  fakerDE_AT,
  fakerEN_AU,
  fakerEN_CA,
  fakerEN_GB,
  fakerEN_IE,
  fakerEN_IN,
  fakerEN_NG,
  fakerEN_US,
  fakerEN_ZA,
  fakerES_MX,
  fakerFI,
  fakerFR,
  fakerID_ID,
  fakerIT,
  fakerNB_NO,
  fakerNL,
  fakerPL,
  fakerPT_BR,
  fakerPT_PT,
  fakerSV,
  fakerTR,
  he,
  hy,
  ja,
  ka_GE,
  ko,
  ne,
  ru,
  th,
  vi,
  zh_TW,
  type LocaleDefinition,
} from '@faker-js/faker';
import type { CellValue } from 'streak-filter/core';
import { columns, rows as handWritten } from '../demo/data.ts';

const OUTPUT = new URL('../demo/public/data-10k.json', import.meta.url);
const COUNT = 10_000;
const TODAY = Date.UTC(2026, 11, 2); // fixed, so the file doesn't change from day to day
const DAY = 86_400_000;
const YEAR = 365 * DAY;

/** Numbers, dates and picks; the locales below only supply names and places. */
const rng = new Faker({ locale: [en, base], seed: 2026 });

/** Cells in `columns` order. */
type Cells = [
  project: string,
  lead: string | null,
  status: string,
  start: number | null,
  due: number | null,
  inspected: number | null,
  email: string | null,
  city: string,
  country: string,
  cranes: number | null,
  budget: number | null,
  spent: number | null,
];

// ── Schedule and money, consistent with the status ──────────────────────────

const STATUSES = [
  { value: 'Planning', weight: 15 },
  { value: 'Permitting', weight: 15 },
  { value: 'In progress', weight: 40 },
  { value: 'On hold', weight: 10 },
  { value: 'Completed', weight: 20 },
];

/** A calendar day (UTC midnight) between two instants. */
function day(from: number, to: number): number {
  const ms = rng.number.int({ min: Math.round(from), max: Math.round(to) });
  return ms - (ms % DAY);
}

const maybe = <T>(chance: number, value: T): T | null =>
  rng.datatype.boolean(chance) ? null : value;

/** Everything after the name, lead and place: status, dates, cranes, money. */
type Progress = [
  status: string,
  start: number | null,
  due: number | null,
  inspected: number | null,
  cranes: number | null,
  budget: number | null,
  spent: number | null,
];

function progress(): Progress {
  const status = rng.helpers.weightedArrayElement(STATUSES);
  const upcoming = status === 'Planning' || status === 'Permitting';
  const completed = status === 'Completed';

  const start = upcoming
    ? day(TODAY + 30 * DAY, TODAY + 2.5 * YEAR)
    : completed
      ? day(TODAY - 6 * YEAR, TODAY - YEAR)
      : day(TODAY - 4 * YEAR, TODAY - 60 * DAY);
  const due = completed
    ? day(start + YEAR / 2, Math.min(TODAY - 7 * DAY, start + 3 * YEAR))
    : day(start + YEAR / 2, start + 4 * YEAR);
  const inspected = upcoming
    ? null
    : completed
      ? day(Math.max(start, due - 30 * DAY), due)
      : day(Math.max(start, TODAY - 120 * DAY), TODAY - DAY);

  const budget = Math.round(10 ** rng.number.float({ min: 6, max: 8.4 }) / 10_000) * 10_000;
  const share = {
    Planning: [0, 0],
    Permitting: [0, 0.03],
    'In progress': [0.1, 0.9],
    'On hold': [0.05, 0.6],
    Completed: [0.9, 1.12],
  }[status] ?? [0, 0];
  const raw = budget * rng.number.float({ min: share[0] ?? 0, max: share[1] ?? 0 });
  const spent = rng.datatype.boolean(0.25) ? Math.round(raw * 4) / 4 : Math.round(raw);
  const cranes = Math.max(
    0,
    Math.round(Math.log10(budget) * 2 - 12 + rng.number.float({ min: -1, max: 1 })),
  );

  return [
    status,
    upcoming ? maybe(0.1, start) : start,
    completed ? due : maybe(0.06, due),
    inspected,
    upcoming ? maybe(0.8, cranes) : cranes,
    maybe(0.02, budget),
    status === 'Planning' ? maybe(0.5, 0) : spent,
  ];
}

function row(
  project: string,
  lead: string | null,
  email: string | null,
  city: string,
  country: string,
): Cells {
  const [status, start, due, inspected, cranes, budget, spent] = progress();
  return [
    project,
    lead,
    status,
    start,
    due,
    inspected,
    email,
    city,
    country,
    cranes,
    budget,
    spent,
  ];
}

// ── 16 languages, 10 rows each ───────────────────────────────────────────────

interface Language {
  country: string;
  tld: string;
  /** "Tower", "Bridge", "School"; `first` when the noun comes before the place. */
  nouns: [string, string, string];
  first?: true;
  person: () => string;
  city: () => string;
  /** A street, or a city where the locale has no streets. */
  place: () => string;
}

/** Names and places from one Faker locale only: no English fallback in these rows. */
function locale(
  definitions: LocaleDefinition,
  /** Korean, Japanese, Chinese: family name first. */
  order: 'given family' | 'familygiven' | 'family given' = 'given family',
): Pick<Language, 'person' | 'city' | 'place'> {
  const f = new Faker({ locale: [definitions, base], seed: rng.number.int(1_000_000) });
  const person = () => {
    const given = f.person.firstName();
    const family = f.person.lastName();
    if (order === 'familygiven') return family + given;
    return order === 'family given' ? `${family} ${given}` : `${given} ${family}`;
  };
  const city = () => f.location.city();
  const place = () => {
    try {
      return f.location.street();
    } catch {
      return city();
    }
  };
  return { person, city, place };
}

/** Faker has no Tagalog locale. */
function tagalog(): Pick<Language, 'person' | 'city' | 'place'> {
  const given = [
    'Maria',
    'Jose',
    'Andres',
    'Ligaya',
    'Rizalino',
    'Corazon',
    'Datu',
    'Imelda',
    'Teodoro',
    'Luningning',
  ];
  const family = [
    'Santos',
    'Dela Cruz',
    'Bautista',
    'Reyes',
    'Mendoza',
    'Villanueva',
    'Mangubat',
    'Ramos',
    'Aquino',
    'Garcia',
  ];
  const cities = [
    'Maynila',
    'Lungsod Quezon',
    'Cebu',
    'Davao',
    'Iloilo',
    'Baguio',
    'Makati',
    'Taguig',
    'Pasig',
    'Zamboanga',
  ];
  const streets = [
    'Kalye Mabini',
    'Daang Rizal',
    'Abenida Bonifacio',
    'Kalye Luna',
    'Daang Maharlika',
  ];
  return {
    person: () => `${rng.helpers.arrayElement(given)} ${rng.helpers.arrayElement(family)}`,
    city: () => rng.helpers.arrayElement(cities),
    place: () => rng.helpers.arrayElement(streets),
  };
}

const LANGUAGES: Language[] = [
  { country: '대한민국', tld: 'kr', nouns: ['타워', '대교', '학교'], ...locale(ko, 'familygiven') },
  { country: 'السعودية', tld: 'sa', nouns: ['برج', 'جسر', 'مدرسة'], first: true, ...locale(ar) },
  { country: 'Россия', tld: 'ru', nouns: ['Башня', 'Мост', 'Школа'], first: true, ...locale(ru) },
  {
    country: 'Pilipinas',
    tld: 'ph',
    nouns: ['Tore', 'Tulay', 'Paaralan'],
    first: true,
    ...tagalog(),
  },
  { country: 'ישראל', tld: 'il', nouns: ['מגדל', 'גשר', 'בית ספר'], first: true, ...locale(he) },
  {
    country: 'España',
    tld: 'es',
    nouns: ['Torre', 'Puente', 'Escuela'],
    first: true,
    ...locale(es),
  },
  { country: '日本', tld: 'jp', nouns: ['タワー', '橋', '学校'], ...locale(ja, 'family given') },
  { country: '臺灣', tld: 'tw', nouns: ['大樓', '大橋', '學校'], ...locale(zh_TW, 'familygiven') },
  { country: 'საქართველო', tld: 'ge', nouns: ['კოშკი', 'ხიდი', 'სკოლა'], ...locale(ka_GE) },
  {
    country: 'ประเทศไทย',
    tld: 'th',
    nouns: ['อาคาร', 'สะพาน', 'โรงเรียน'],
    first: true,
    ...locale(th),
  },
  {
    country: 'Ελλάδα',
    tld: 'gr',
    nouns: ['Πύργος', 'Γέφυρα', 'Σχολείο'],
    first: true,
    ...locale(el),
  },
  { country: 'Հայաստան', tld: 'am', nouns: ['Աշտարակ', 'Կամուրջ', 'Դպրոց'], ...locale(hy) },
  { country: 'नेपाल', tld: 'np', nouns: ['टावर', 'पुल', 'विद्यालय'], ...locale(ne) },
  { country: 'ދިވެހިރާއްޖެ', tld: 'mv', nouns: ['ޓަވަރު', 'ބްރިޖު', 'ސްކޫލް'], ...locale(dv) },
  { country: 'ایران', tld: 'ir', nouns: ['برج', 'پل', 'مدرسه'], first: true, ...locale(fa) },
  { country: 'Việt Nam', tld: 'vn', nouns: ['Tháp', 'Cầu', 'Trường'], first: true, ...locale(vi) },
];

let site = 0;
function languageRow(language: Language): Cells {
  const noun = rng.helpers.arrayElement(language.nouns);
  const place = language.place();
  const project = language.first ? `${noun} ${place}` : `${place} ${noun}`;
  const email = maybe(0.2, `site${++site}@example.${language.tld}`);
  return row(project, maybe(0.05, language.person()), email, language.city(), language.country);
}

// ── The bulk: Latin-script locales ───────────────────────────────────────────

const REGIONS: [Faker, country: string, tld: string][] = [
  [fakerEN_US, 'United States', 'com'],
  [fakerEN_GB, 'United Kingdom', 'co.uk'],
  [fakerEN_CA, 'Canada', 'ca'],
  [fakerEN_AU, 'Australia', 'com.au'],
  [fakerEN_IE, 'Ireland', 'ie'],
  [fakerEN_ZA, 'South Africa', 'co.za'],
  [fakerEN_IN, 'India', 'in'],
  [fakerEN_NG, 'Nigeria', 'ng'],
  [fakerDE, 'Germany', 'de'],
  [fakerDE_AT, 'Austria', 'at'],
  [fakerFR, 'France', 'fr'],
  [fakerIT, 'Italy', 'it'],
  [fakerNL, 'Netherlands', 'nl'],
  [fakerPL, 'Poland', 'pl'],
  [fakerCS_CZ, 'Czechia', 'cz'],
  [fakerPT_BR, 'Brazil', 'com.br'],
  [fakerPT_PT, 'Portugal', 'pt'],
  [fakerES_MX, 'Mexico', 'mx'],
  [fakerSV, 'Sweden', 'se'],
  [fakerNB_NO, 'Norway', 'no'],
  [fakerDA, 'Denmark', 'dk'],
  [fakerFI, 'Finland', 'fi'],
  [fakerTR, 'Türkiye', 'com.tr'],
  [fakerID_ID, 'Indonesia', 'co.id'],
];
REGIONS.forEach(([faker], index) => faker.seed(100 + index));

const KINDS = [
  'Tower',
  'Bridge',
  'Clinic',
  'Primary School',
  'Tram Depot',
  'Warehouse',
  'Rail Station',
  'Plaza',
  'Lofts',
  'Ferry Terminal',
  'Data Center',
  'Stadium Roof',
  'Hotel',
  'Tech Campus',
  'Substation',
  'Retrofit',
  'Apartments',
  'Library',
  'Water Treatment Plant',
  'Parking Structure',
  'Office Refit',
  'Pedestrian Bridge',
  'Seawall Upgrade',
  'Townhomes',
  'Logistics Hub',
];

/** `Atılgan Gürmen` → `atilgan`, `gurmen`: like the hand-written rows' addresses. */
function ascii(name: string): string {
  const letters: Record<string, string> = { ı: 'i', ł: 'l', ø: 'o', æ: 'ae', ß: 'ss', đ: 'd' };
  return name
    .toLowerCase()
    .replace(/[ıłøæßđ]/g, (letter) => letters[letter] ?? '')
    .normalize('NFD')
    .replace(/[^a-z]/g, '');
}

function regionRow(): Cells {
  const [faker, country, tld] = rng.helpers.arrayElement(REGIONS);
  const firstName = faker.person.firstName();
  const lastName = faker.person.lastName();
  const place = rng.datatype.boolean() ? faker.location.street() : faker.location.city();
  const email = `${ascii(firstName)}.${ascii(lastName)}@example.${tld}`;
  return row(
    `${place} ${rng.helpers.arrayElement(KINDS)}`,
    maybe(0.03, `${firstName} ${lastName}`),
    maybe(0.05, email),
    faker.location.city(),
    country,
  );
}

// ── Write ────────────────────────────────────────────────────────────────────

const first: CellValue[][] = handWritten.map((r) =>
  columns.map((column) => r.values[column.id] ?? null),
);
const languages = LANGUAGES.flatMap((language) =>
  Array.from({ length: 10 }, () => languageRow(language)),
);
const rest = Array.from({ length: COUNT - first.length - languages.length }, regionRow);
const all = [...first, ...languages, ...rest];

// One row per line: the file stays reviewable and diffs stay small.
writeFileSync(
  OUTPUT,
  `{"columns":${JSON.stringify(columns.map((column) => column.id))},"rows":[\n${all
    .map((cells) => JSON.stringify(cells))
    .join(',\n')}\n]}\n`,
);
console.log(`Wrote ${all.length} rows to ${OUTPUT.pathname}`);
