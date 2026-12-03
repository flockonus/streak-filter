import type { CellValue, Column, DropdownColumn, DropdownSet, Row } from 'streak-filter/core';

/**
 * The values the status field holds, collected from the data, with a colour each. Plain runtime
 * data, as a pipeline's settings would deliver it: a set can change without a code change.
 * The colours are dark enough for white text (4.5:1), as the stage bar draws it.
 */
export const constructionStatus: DropdownSet = {
  name: 'construction-status',
  options: ['Planning', 'Permitting', 'In progress', 'On hold', 'Completed'],
  colors: {
    Planning: '#7c3aed',
    Permitting: '#c2410c',
    'In progress': '#2563eb',
    'On hold': '#be123c',
    Completed: '#15803d',
  },
};

/** The pipeline's stages, shown by the stage bar. */
export const statusColumn: DropdownColumn = {
  id: 'status',
  title: 'Status',
  type: 'dropdown',
  set: constructionStatus,
};

/** Mock pipeline: construction projects. Hand-written; `null` marks deliberate holes. */
export const columns: Column[] = [
  { id: 'project', title: 'Project name', type: 'text' },
  { id: 'lead', title: 'Site lead 👷 ', type: 'text' },
  statusColumn,
  { id: 'start', title: 'Start date', type: 'date' },
  { id: 'due', title: 'Target completion', type: 'date' },
  { id: 'inspected', title: 'Last inspection', type: 'date' },
  { id: 'email', title: 'Contact email', type: 'email' },
  { id: 'city', title: 'City', type: 'text' },
  { id: 'country', title: 'Country', type: 'text' },
  { id: 'cranes', title: 'クレーン Cranes', type: 'number' },
  { id: 'budget', title: '预算 Budget', type: 'number' },
  { id: 'spent', title: 'Cost to date', type: 'number' },
];

type Text = string | null;
type Num = number | null;
/** Epoch milliseconds (UTC midnight), as `Date.getTime()` returns. */
type DateMs = number | null;

/** Positional, in `columns` order — keeps 30 rows readable at a glance. */
type RawRow = [Text, Text, Text, DateMs, DateMs, DateMs, Text, Text, Text, Num, Num, Num];

// prettier-ignore
const raw: RawRow[] = [
  ['Harbor View Tower', 'Lena Fischer', 'In progress', 1741564800000, 1814313600000, 1794960000000, 'lena.fischer@example.com', 'Hamburg', 'Germany', 3, 48500000, 21340000.5],
  ['Riverside Clinic Annex', 'Адам Okafor', 'Planning', 1799971200000, 1838160000000, null, 'm.okafor@example.com', 'Lagos', 'Nigeria', null, 12750000, 0],
  ['新宿 Rail Overpass', 'Kenji Watanabe', 'In progress', 1725235200000, 1829260800000, 1795564800000, 'k.watanabe@example.jp', 'Tokyo', 'Japan', 5, 96200000, 58110420],
  ['Maple Street Townhomes', 'Emily Carter', 'Completed', 1683504000000, 1740700800000, 1740009600000, 'emily.carter@example.com', 'Portland', 'United States', 1, 6400000, 6512300.75],
  ['Pudong Logistics Hub', 'Li Wei', 'On hold', 1748736000000, null, 1775952000000, 'li.wei@example.cn', 'Shanghai', 'China', 4, 73000000, 18920000],
  ['Lakeside Primary School', 'Sofia Rossi', 'Permitting', 1791158400000, 1851292800000, null, null, 'Como', 'Italy', null, 9800000, 145000],
  ['Desert Solar Farm Substation', 'Omar Haddad', 'In progress', 1763596800000, 1805068800000, 1793318400000, 'omar.haddad@example.com', 'Dubai', 'United Arab Emirates', 2, 31500000, 12004500],
  ['Old Mill Loft Conversion', null, 'Planning', null, null, null, 'info@oldmill.example.com', 'Manchester', 'United Kingdom', null, 4200000, null],
  ['Northgate Parking Structure', 'Daniel Kim', 'Completed', 1660521600000, 1706659200000, 1705881600000, 'daniel.kim@example.com', 'Seoul', 'South Korea', 2, 18300000, 17950000],
  ['Bayfront Convention Center', 'Isabela Costa', 'In progress', 1707696000000, 1822262400000, 1795910400000, 'isabela.costa@example.com.br', 'São Paulo', 'Brazil', 6, 210000000, 132450000],
  ['Alpine Ski Lodge', 'Lukas Huber', 'On hold', 1745280000000, 1827532800000, 1764720000000, 'lukas.huber@example.at', 'Innsbruck', 'Austria', 1, 15600000, 4380000],
  ['Greenway Pedestrian Bridge', 'Priya Nair', 'In progress', 1767830400000, 1810771200000, 1794614400000, 'priya.nair@example.in', 'Bengaluru', 'India', 2, 8750000, 3210980.25],
  ['Westfield Data Center', 'Hannah Schmidt', 'Permitting', 1803859200000, 1860451200000, null, 'h.schmidt@example.de', 'Frankfurt', 'Germany', null, 142000000, 950000],
  ['Coral Bay Resort Phase II', null, 'Planning', 1811808000000, null, null, null, 'Cairns', 'Australia', null, null, null],
  ['Kowloon Hillside Apartments', 'Chan Mei Ling', 'In progress', 1731283200000, 1817683200000, 1795219200000, 'meiling.chan@example.hk', 'Hong Kong', 'China', 4, 88400000, 51220000],
  ['Union Station Retrofit', "James O'Connor", 'In progress', 1752451200000, 1798675200000, 1795737600000, 'j.oconnor@example.com', 'Chicago', 'United States', 2, 27900000, 25110000],
  ['Fjord Ferry Terminal', 'Ingrid Larsen', 'Completed', 1679270400000, 1760054400000, 1759276800000, 'ingrid.larsen@example.no', 'Bergen', 'Norway', 1, 22100000, 23480000],
  ['Mercado Central Restoration', 'Carlos Mendoza', 'On hold', 1757376000000, null, 1771286400000, 'carlos.mendoza@example.mx', 'Mexico City', 'Mexico', null, 11300000, 2760000],
  ['Osaka Bay Warehouse 7', 'Yuki Tanaka', 'Permitting', 1802563200000, 1838073600000, null, 'yuki.tanaka@example.jp', 'Osaka', 'Japan', 2, 19800000, 0],
  ['Hilltop Water Treatment Plant', 'Aisha Bello', 'In progress', 1737936000000, 1823558400000, 1794096000000, 'aisha.bello@example.com', 'Abuja', 'Nigeria', 3, 54600000, 30180000],
  ['Rue Lafayette Office Refit', 'Camille Dubois', 'Completed', 1746403200000, 1774569600000, 1774396800000, 'camille.dubois@example.fr', 'Paris', 'France', null, 3900000, 3874210.4],
  ['Cascade Wind Turbine Bases', 'Noah Thompson', 'In progress', 1775001600000, 1814400000000, null, 'noah.thompson@example.ca', 'Calgary', 'Canada', 2, 16250000, 5400000],
  ['Marina Seawall Upgrade', 'Fatima Al-Sayed', 'Planning', 1807315200000, 1864512000000, null, 'f.alsayed@example.com', 'Doha', 'Qatar', null, 64000000, null],
  ['Kraków Tram Depot', 'Piotr Nowak', 'In progress', 1760313600000, 1809043200000, 1795046400000, 'piotr.nowak@example.pl', 'Kraków', 'Poland', 2, 23700000, 11950000],
  ['Sunset Hills Senior Living', 'Grace Liu', 'Permitting', null, 1845936000000, null, 'grace.liu@example.com', 'San Diego', 'United States', null, 33400000, 410000],
  ['Cape Town Stadium Roof', 'Thabo Mokoena', 'On hold', 1718582400000, null, 1754265600000, 'thabo.mokoena@example.co.za', 'Cape Town', 'South Africa', 3, 41200000, 19870000],
  ['Andes Highway Tunnel', 'Valentina Rojas', 'In progress', 1699228800000, 1835308800000, 1794441600000, 'v.rojas@example.cl', 'Santiago', 'Chile', 4, 187000000, 104300000],
  ['Canal District Hotel', 'Pieter de Vries', 'Completed', 1643673600000, 1726358400000, 1725926400000, 'pieter.devries@example.nl', 'Amsterdam', 'Netherlands', 2, 37800000, 39120500],
  ['Shenzhen Tech Campus Block C', 'Zhang Hao', 'In progress', 1755475200000, 1825891200000, 1795651200000, 'zhang.hao@example.cn', 'Shenzhen', 'China', 5, 125000000, 67340000],
  ['Lakeshore Boardwalk', null, 'Planning', 1809129600000, 1822348800000, null, null, 'Toronto', 'Canada', null, 2600000, null],
];

export const rows: Row[] = raw.map((cells, index) => ({
  id: `box-${index + 1}`,
  values: Object.fromEntries(
    columns.map((column, i): [string, CellValue] => [column.id, cells[i] ?? null]),
  ),
}));
