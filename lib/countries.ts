// Country names -> ISO 3166-1 alpha-2 codes, used for flags and the "Africa" view.
// Names are matched loosely (case, accents, "the" ignored). Add a spelling to ALIASES if a source uses another.

const PAIRS = `AF Afghanistan|AL Albania|DZ Algeria|AD Andorra|AO Angola|AG Antigua and Barbuda|AR Argentina|AM Armenia|AU Australia|AT Austria|AZ Azerbaijan|BS Bahamas|BH Bahrain|BD Bangladesh|BB Barbados|BY Belarus|BE Belgium|BZ Belize|BJ Benin|BT Bhutan|BO Bolivia|BA Bosnia and Herzegovina|BW Botswana|BR Brazil|BN Brunei|BG Bulgaria|BF Burkina Faso|BI Burundi|CV Cape Verde|KH Cambodia|CM Cameroon|CA Canada|CF Central African Republic|TD Chad|CL Chile|CN China|CO Colombia|KM Comoros|CG Congo|CD DR Congo|CR Costa Rica|CI Ivory Coast|HR Croatia|CU Cuba|CY Cyprus|CZ Czech Republic|DK Denmark|DJ Djibouti|DO Dominican Republic|EC Ecuador|EG Egypt|SV El Salvador|GQ Equatorial Guinea|ER Eritrea|EE Estonia|SZ Eswatini|ET Ethiopia|FJ Fiji|FI Finland|FR France|GA Gabon|GM Gambia|GE Georgia|DE Germany|GH Ghana|GR Greece|GT Guatemala|GN Guinea|GW Guinea-Bissau|GY Guyana|HT Haiti|HN Honduras|HK Hong Kong|HU Hungary|IS Iceland|IN India|ID Indonesia|IR Iran|IQ Iraq|IE Ireland|IL Israel|IT Italy|JM Jamaica|JP Japan|JO Jordan|KZ Kazakhstan|KE Kenya|KR South Korea|KW Kuwait|KG Kyrgyzstan|LA Laos|LV Latvia|LB Lebanon|LS Lesotho|LR Liberia|LY Libya|LT Lithuania|LU Luxembourg|MO Macau|MG Madagascar|MW Malawi|MY Malaysia|MV Maldives|ML Mali|MT Malta|MR Mauritania|MU Mauritius|MX Mexico|MD Moldova|MN Mongolia|ME Montenegro|MA Morocco|MZ Mozambique|MM Myanmar|NA Namibia|NP Nepal|NL Netherlands|NZ New Zealand|NI Nicaragua|NE Niger|NG Nigeria|MK North Macedonia|NO Norway|OM Oman|PK Pakistan|PS Palestine|PA Panama|PG Papua New Guinea|PY Paraguay|PE Peru|PH Philippines|PL Poland|PT Portugal|PR Puerto Rico|QA Qatar|RO Romania|RU Russia|RW Rwanda|SA Saudi Arabia|SN Senegal|RS Serbia|SC Seychelles|SL Sierra Leone|SG Singapore|SK Slovakia|SI Slovenia|SO Somalia|ZA South Africa|SS South Sudan|ES Spain|LK Sri Lanka|SD Sudan|SR Suriname|SE Sweden|CH Switzerland|SY Syria|TW Taiwan|TJ Tajikistan|TZ Tanzania|TH Thailand|TL Timor-Leste|TG Togo|TT Trinidad and Tobago|TN Tunisia|TR Turkey|TM Turkmenistan|UG Uganda|UA Ukraine|AE United Arab Emirates|GB United Kingdom|US United States|UY Uruguay|UZ Uzbekistan|VE Venezuela|VN Vietnam|YE Yemen|ZM Zambia|ZW Zimbabwe|GP Guadeloupe`;

const ALIASES: Record<string, string> = {
  "cote d'ivoire": 'CI', 'côte d’ivoire': 'CI', 'cote divoire': 'CI',
  'democratic republic of the congo': 'CD', 'dr congo': 'CD', 'drc': 'CD', 'congo dr': 'CD', 'congo-kinshasa': 'CD',
  'republic of the congo': 'CG', 'congo-brazzaville': 'CG',
  'cabo verde': 'CV', 'swaziland': 'SZ', 'usa': 'US', 'u.s.a.': 'US', 'america': 'US',
  'uk': 'GB', 'england': 'GB', 'scotland': 'GB', 'wales': 'GB', 'great britain': 'GB',
  'korea': 'KR', 'republic of korea': 'KR', 'korea republic': 'KR', 'uae': 'AE', 'czechia': 'CZ',
  'turkiye': 'TR', 'türkiye': 'TR', 'burma': 'MM', 'east timor': 'TL', 'viet nam': 'VN',
  'brunei darussalam': 'BN', 'chinese taipei': 'TW', 'hong kong china': 'HK', 'macau china': 'MO', 'macau, china': 'MO', 'hong kong, china': 'HK', 'macao': 'MO',
  'russian federation': 'RU', 'the gambia': 'GM', 'the bahamas': 'BS', 'macedonia': 'MK',
};

// African Union member states (ISO codes)
const AFRICA = new Set(
  'DZ AO BJ BW BF BI CV CM CF TD KM CG CD CI DJ EG GQ ER SZ ET GA GM GH GN GW KE LS LR LY MG MW ML MR MU MA MZ NA NE NG RW SN SC SL SO ZA SS SD TZ TG TN UG ZM ZW'.split(' '),
);

function norm(s: string): string {
  return s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/^the\s+/, '')
    .replace(/\s+/g, ' ')
    .trim();
}

const BY_NAME = new Map<string, string>();
for (const pair of PAIRS.split('|')) {
  BY_NAME.set(norm(pair.slice(3)), pair.slice(0, 2));
}
for (const [k, v] of Object.entries(ALIASES)) BY_NAME.set(norm(k), v);

/** ISO code for a country name, or null if it is not a country we know. */
export function countryCode(name: string | null | undefined): string | null {
  if (!name) return null;
  const n = norm(name);
  return BY_NAME.get(n) ?? (/^[a-z]{2}$/.test(n) ? n.toUpperCase() : null);
}

/** Flag emoji for a country name, or '' when unknown. */
export function flagEmoji(name: string | null | undefined): string {
  const code = countryCode(name);
  if (!code) return '';
  return String.fromCodePoint(...[...code].map((c) => 0x1f1a5 + c.charCodeAt(0)));
}

export function isAfrican(name: string | null | undefined): boolean {
  const code = countryCode(name);
  return !!code && AFRICA.has(code);
}
