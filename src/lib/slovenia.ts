/** Reference data for Slovenia: statistical regions, municipalities and industries. */

export interface Region {
  key: string;
  name: string;
  center: string;
  municipalities: string[];
}

export const REGIONS: Region[] = [
  {
    key: 'osrednjeslovenska', name: 'Osrednjeslovenska', center: 'Ljubljana',
    municipalities: ['Ljubljana', 'Domžale', 'Kamnik', 'Grosuplje', 'Vrhnika', 'Logatec', 'Litija', 'Medvode', 'Ivančna Gorica', 'Škofljica', 'Ig', 'Brezovica', 'Dobrova - Polhov Gradec', 'Horjul', 'Komenda', 'Mengeš', 'Trzin', 'Vodice', 'Moravče', 'Lukovica', 'Dol pri Ljubljani', 'Šmartno pri Litiji', 'Velike Lašče', 'Dobrepolje', 'Borovnica', 'Log - Dragomer'],
  },
  {
    key: 'podravska', name: 'Podravska', center: 'Maribor',
    municipalities: ['Maribor', 'Ptuj', 'Slovenska Bistrica', 'Ruše', 'Lenart', 'Ormož', 'Hoče - Slivnica', 'Miklavž na Dravskem polju', 'Rače - Fram', 'Starše', 'Kidričevo', 'Selnica ob Dravi', 'Pesnica', 'Šentilj', 'Duplek', 'Gorišnica', 'Majšperk', 'Videm', 'Markovci'],
  },
  {
    key: 'savinjska', name: 'Savinjska', center: 'Celje',
    municipalities: ['Celje', 'Velenje', 'Žalec', 'Šentjur', 'Slovenske Konjice', 'Rogaška Slatina', 'Laško', 'Šoštanj', 'Mozirje', 'Polzela', 'Prebold', 'Vojnik', 'Štore', 'Šmarje pri Jelšah', 'Zreče', 'Braslovče', 'Vransko', 'Tabor', 'Dobrna', 'Rogatec', 'Podčetrtek', 'Kozje', 'Nazarje', 'Gornji Grad', 'Ljubno', 'Luče', 'Solčava', 'Šmartno ob Paki', 'Dobje'],
  },
  {
    key: 'gorenjska', name: 'Gorenjska', center: 'Kranj',
    municipalities: ['Kranj', 'Jesenice', 'Škofja Loka', 'Radovljica', 'Bled', 'Tržič', 'Kranjska Gora', 'Bohinj', 'Naklo', 'Cerklje na Gorenjskem', 'Šenčur', 'Preddvor', 'Jezersko', 'Žirovnica', 'Gorenja vas - Poljane', 'Železniki', 'Žiri', 'Gorje'],
  },
  {
    key: 'obalno-kraska', name: 'Obalno-kraška', center: 'Koper',
    municipalities: ['Koper', 'Izola', 'Piran', 'Ankaran', 'Sežana', 'Divača', 'Hrpelje - Kozina', 'Komen'],
  },
  {
    key: 'jugovzhodna', name: 'Jugovzhodna Slovenija', center: 'Novo mesto',
    municipalities: ['Novo mesto', 'Kočevje', 'Črnomelj', 'Metlika', 'Ribnica', 'Trebnje', 'Šentjernej', 'Dolenjske Toplice', 'Žužemberk', 'Mirna Peč', 'Straža', 'Semič', 'Škocjan', 'Mokronog - Trebelno', 'Šmarješke Toplice', 'Mirna', 'Sodražica', 'Loški Potok', 'Osilnica', 'Kostel'],
  },
  {
    key: 'goriska', name: 'Goriška', center: 'Nova Gorica',
    municipalities: ['Nova Gorica', 'Ajdovščina', 'Tolmin', 'Idrija', 'Šempeter - Vrtojba', 'Renče - Vogrsko', 'Miren - Kostanjevica', 'Kanal', 'Brda', 'Bovec', 'Kobarid', 'Cerkno', 'Vipava'],
  },
  {
    key: 'pomurska', name: 'Pomurska', center: 'Murska Sobota',
    municipalities: ['Murska Sobota', 'Lendava', 'Ljutomer', 'Gornja Radgona', 'Radenci', 'Beltinci', 'Turnišče', 'Črenšovci', 'Puconci', 'Moravske Toplice', 'Tišina', 'Cankova', 'Rogašovci', 'Šalovci', 'Kuzma', 'Gornji Petrovci', 'Hodoš', 'Dobrovnik', 'Odranci', 'Velika Polana', 'Kobilje', 'Razkrižje', 'Križevci', 'Veržej', 'Apače', 'Sveti Jurij ob Ščavnici'],
  },
  {
    key: 'koroska', name: 'Koroška', center: 'Slovenj Gradec',
    municipalities: ['Slovenj Gradec', 'Ravne na Koroškem', 'Dravograd', 'Radlje ob Dravi', 'Prevalje', 'Mežica', 'Črna na Koroškem', 'Muta', 'Vuzenica', 'Mislinja', 'Podvelka', 'Ribnica na Pohorju'],
  },
  {
    key: 'posavska', name: 'Posavska', center: 'Krško',
    municipalities: ['Krško', 'Brežice', 'Sevnica', 'Kostanjevica na Krki', 'Radeče', 'Bistrica ob Sotli'],
  },
  {
    key: 'zasavska', name: 'Zasavska', center: 'Trbovlje',
    municipalities: ['Trbovlje', 'Zagorje ob Savi', 'Hrastnik'],
  },
  {
    key: 'primorsko-notranjska', name: 'Primorsko-notranjska', center: 'Postojna',
    municipalities: ['Postojna', 'Ilirska Bistrica', 'Cerknica', 'Pivka', 'Loška dolina', 'Bloke'],
  },
];

export const ALL_MUNICIPALITIES = REGIONS.flatMap((r) => r.municipalities).sort((a, b) => a.localeCompare(b, 'sl'));

export function regionForMunicipality(municipality: string | null | undefined): string | null {
  if (!municipality) return null;
  const m = foldText(municipality);
  for (const r of REGIONS) {
    if (r.municipalities.some((x) => foldText(x) === m || foldText(x).replace(/ - /g, '-') === m)) return r.name;
  }
  return null;
}

export interface Industry {
  key: string;
  label: string;
  /** OpenStreetMap tag filters (key=value regex) used by the Overpass data source */
  osm: Array<[string, string]>;
  /** SKD 2008 (NACE) code prefixes used to classify register (AJPES) records */
  skd: string[];
  /** Relative value of a professional website for this industry, 0-15 points */
  websiteValue: number;
  keywords: string[];
}

export const INDUSTRIES: Industry[] = [
  { key: 'restaurant', label: 'Restaurants', osm: [['amenity', '^(restaurant|fast_food)$']], skd: ['56.1'], websiteValue: 12, keywords: ['restavracija', 'gostilna', 'pizzerija', 'restaurant', 'gostišče'] },
  { key: 'cafe', label: 'Cafes & bars', osm: [['amenity', '^(cafe|bar|pub)$']], skd: ['56.3'], websiteValue: 8, keywords: ['kavarna', 'bar', 'cafe', 'okrepčevalnica'] },
  { key: 'auto_repair', label: 'Automotive repair', osm: [['shop', '^(car_repair|tyres)$']], skd: ['45.2', '45.3'], websiteValue: 10, keywords: ['avtoservis', 'avtomehanika', 'vulkanizerstvo', 'avtokleparstvo', 'servis vozil'] },
  { key: 'construction', label: 'Construction', osm: [['craft', '^(builder|roofer|carpenter|tiler|plasterer|stonemason)$'], ['office', '^construction_company$']], skd: ['41', '42', '43.3', '43.9'], websiteValue: 14, keywords: ['gradbeništvo', 'gradnje', 'gradbena', 'krovstvo', 'tesarstvo', 'zidarstvo', 'fasade'] },
  { key: 'electrician', label: 'Electricians', osm: [['craft', '^electrician$']], skd: ['43.21'], websiteValue: 12, keywords: ['elektro', 'elektroinštalacije', 'električar'] },
  { key: 'plumber', label: 'Plumbers & HVAC', osm: [['craft', '^(plumber|hvac|heating_engineer)$']], skd: ['43.22'], websiteValue: 12, keywords: ['vodovod', 'inštalacije', 'ogrevanje', 'vodoinštalater', 'klima'] },
  { key: 'hair_salon', label: 'Hair salons', osm: [['shop', '^hairdresser$']], skd: ['96.02'], websiteValue: 10, keywords: ['frizerski', 'frizer', 'frizerstvo'] },
  { key: 'beauty_salon', label: 'Beauty salons', osm: [['shop', '^(beauty|cosmetics|massage)$']], skd: ['96.04', '96.09'], websiteValue: 12, keywords: ['kozmetični', 'kozmetika', 'masaža', 'pedikura', 'manikura', 'beauty'] },
  { key: 'dentist', label: 'Dentists', osm: [['amenity', '^dentist$'], ['healthcare', '^dentist$']], skd: ['86.23'], websiteValue: 15, keywords: ['zobozdravnik', 'zobna', 'dental', 'zobozdravstvo', 'ordinacija'] },
  { key: 'shop', label: 'Small shops', osm: [['shop', '^(convenience|clothes|gift|florist|bakery|butcher|shoes|jewelry|optician|books|furniture|hardware|bicycle|pet|toys|sports|electronics|garden_centre|deli|wine)$']], skd: ['47'], websiteValue: 9, keywords: ['trgovina', 'prodajalna', 'shop', 'butik', 'cvetličarna', 'pekarna'] },
  { key: 'hotel', label: 'Hotels & accommodation', osm: [['tourism', '^(hotel|guest_house|motel|hostel|apartment|chalet)$']], skd: ['55.1', '55.2'], websiteValue: 15, keywords: ['hotel', 'apartmaji', 'penzion', 'prenočišča', 'sobe', 'turistična kmetija'] },
  { key: 'tourism', label: 'Tourism businesses', osm: [['shop', '^travel_agency$'], ['office', '^(travel_agent|guide)$'], ['tourism', '^(camp_site|attraction)$']], skd: ['79', '93.29'], websiteValue: 13, keywords: ['turizem', 'turistična', 'agencija', 'izleti', 'kamp'] },
  { key: 'local_services', label: 'Local service providers', osm: [['craft', '^(painter|locksmith|gardener|cleaning|key_cutter|tailor|shoemaker|window_construction|metal_construction|joiner)$'], ['shop', '^(laundry|dry_cleaning|copyshop)$']], skd: ['81', '95', '96.01', '43.34'], websiteValue: 10, keywords: ['storitve', 'čiščenje', 'servis', 'popravila', 'pleskarstvo', 'ključavničarstvo', 'mizarstvo'] },
  { key: 'other', label: 'Other registered businesses', osm: [], skd: [], websiteValue: 6, keywords: [] },
];

export const INDUSTRY_BY_KEY = Object.fromEntries(INDUSTRIES.map((i) => [i.key, i]));

export function industryLabel(key: string | null | undefined): string {
  if (!key) return 'Unclassified';
  return INDUSTRY_BY_KEY[key]?.label ?? key;
}

/** Classify a register record by its SKD code (longest prefix wins), then by keywords in the name/activity. */
export function classifyIndustry(skdCode?: string | null, text?: string | null): string | null {
  if (skdCode) {
    const code = skdCode.trim().replace(',', '.');
    let best: { key: string; len: number } | null = null;
    for (const ind of INDUSTRIES) {
      for (const p of ind.skd) {
        if (code.startsWith(p) && (!best || p.length > best.len)) best = { key: ind.key, len: p.length };
      }
    }
    if (best) return best.key;
  }
  if (text) {
    const t = foldText(text);
    for (const ind of INDUSTRIES) {
      if (ind.keywords.some((k) => t.includes(foldText(k)))) return ind.key;
    }
  }
  return null;
}

/** Lowercase and strip diacritics (č -> c) for matching. */
export function foldText(s: string): string {
  return s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
}
