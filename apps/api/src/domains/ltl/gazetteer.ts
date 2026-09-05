import axios from 'axios';

export interface FreightHub {
  name: string;
  country: string;
  lat: number;
  lng: number;
  aliases: string[];
}

export const EUROPEAN_FREIGHT_HUBS: Record<string, FreightHub> = {
  // Slovenia
  koper: {
    name: 'Koper',
    country: 'SI',
    lat: 45.548,
    lng: 13.730,
    aliases: ['capodistria', 'port of koper', 'luka koper'],
  },
  ljubljana: {
    name: 'Ljubljana',
    country: 'SI',
    lat: 46.056,
    lng: 14.505,
    aliases: ['laibach', 'btc ljubljana'],
  },
  maribor: {
    name: 'Maribor',
    country: 'SI',
    lat: 46.554,
    lng: 15.646,
    aliases: ['marburg'],
  },
  celje: {
    name: 'Celje',
    country: 'SI',
    lat: 46.231,
    lng: 15.260,
    aliases: ['cilli'],
  },
  novomesto: {
    name: 'Novo Mesto',
    country: 'SI',
    lat: 45.803,
    lng: 15.168,
    aliases: ['novo mesto', 'revoz'],
  },

  // Italy
  trieste: {
    name: 'Trieste',
    country: 'IT',
    lat: 45.649,
    lng: 13.776,
    aliases: ['trst', 'porto di trieste'],
  },
  verona: {
    name: 'Verona',
    country: 'IT',
    lat: 45.438,
    lng: 10.992,
    aliases: ['quadrante europa', 'verona interporto'],
  },
  milan: {
    name: 'Milan',
    country: 'IT',
    lat: 45.464,
    lng: 9.190,
    aliases: ['milano', 'interporto milano'],
  },
  bologna: {
    name: 'Bologna',
    country: 'IT',
    lat: 44.494,
    lng: 11.342,
    aliases: ['interporto bologna'],
  },
  venice: {
    name: 'Venice',
    country: 'IT',
    lat: 45.440,
    lng: 12.315,
    aliases: ['venezia', 'marghera'],
  },
  genoa: {
    name: 'Genoa',
    country: 'IT',
    lat: 44.407,
    lng: 8.934,
    aliases: ['genova', 'porto di genova'],
  },

  // Austria
  vienna: {
    name: 'Vienna',
    country: 'AT',
    lat: 48.208,
    lng: 16.373,
    aliases: ['wien', 'freudenau', 'inzersdorf'],
  },
  graz: {
    name: 'Graz',
    country: 'AT',
    lat: 47.070,
    lng: 15.439,
    aliases: ['cargo center graz', 'werndorf'],
  },
  linz: {
    name: 'Linz',
    country: 'AT',
    lat: 48.306,
    lng: 14.286,
    aliases: ['stadthafen linz', 'enns'],
  },
  salzburg: {
    name: 'Salzburg',
    country: 'AT',
    lat: 47.809,
    lng: 13.055,
    aliases: ['salzburg hub'],
  },
  villach: {
    name: 'Villach',
    country: 'AT',
    lat: 46.611,
    lng: 13.855,
    aliases: ['beljak', 'villach sud'],
  },
  innsbruck: {
    name: 'Innsbruck',
    country: 'AT',
    lat: 47.269,
    lng: 11.404,
    aliases: ['brenner hub', 'tirol freight'],
  },

  // Germany
  munich: {
    name: 'Munich',
    country: 'DE',
    lat: 48.135,
    lng: 11.582,
    aliases: ['munchen', 'münchen', 'gvz münchen'],
  },
  nuremberg: {
    name: 'Nuremberg',
    country: 'DE',
    lat: 49.452,
    lng: 11.077,
    aliases: ['nurnberg', 'nürnberg', 'gvz nürnberg'],
  },
  frankfurt: {
    name: 'Frankfurt',
    country: 'DE',
    lat: 50.110,
    lng: 8.682,
    aliases: ['frankfurt am main', 'cargocity'],
  },
  stuttgart: {
    name: 'Stuttgart',
    country: 'DE',
    lat: 48.775,
    lng: 9.182,
    aliases: ['stuttgart hub', 'kornwestheim'],
  },
  mannheim: {
    name: 'Mannheim',
    country: 'DE',
    lat: 49.487,
    lng: 8.466,
    aliases: ['mannheim handelshafen'],
  },
  duisburg: {
    name: 'Duisburg',
    country: 'DE',
    lat: 51.434,
    lng: 6.762,
    aliases: ['duisport', 'ruhr hub'],
  },
  hamburg: {
    name: 'Hamburg',
    country: 'DE',
    lat: 53.551,
    lng: 9.993,
    aliases: ['hafen hamburg', 'port of hamburg'],
  },
  bremen: {
    name: 'Bremen',
    country: 'DE',
    lat: 53.079,
    lng: 8.801,
    aliases: ['bremerhaven', 'gvz bremen'],
  },

  // Croatia & Hungary
  zagreb: {
    name: 'Zagreb',
    country: 'HR',
    lat: 45.815,
    lng: 15.981,
    aliases: ['jankomir', 'zagreb terminal'],
  },
  rijeka: {
    name: 'Rijeka',
    country: 'HR',
    lat: 45.327,
    lng: 14.442,
    aliases: ['fiume', 'luka rijeka'],
  },
  budapest: {
    name: 'Budapest',
    country: 'HU',
    lat: 47.497,
    lng: 19.040,
    aliases: ['bilk', 'budapest intermodal'],
  },

  // Netherlands & Belgium
  rotterdam: {
    name: 'Rotterdam',
    country: 'NL',
    lat: 51.924,
    lng: 4.477,
    aliases: ['port of rotterdam', 'maasvlakte'],
  },
  amsterdam: {
    name: 'Amsterdam',
    country: 'NL',
    lat: 52.367,
    lng: 4.904,
    aliases: ['schiphol cargo'],
  },
  antwerp: {
    name: 'Antwerp',
    country: 'BE',
    lat: 51.219,
    lng: 4.402,
    aliases: ['antwerpen', 'port of antwerp'],
  },
  brussels: {
    name: 'Brussels',
    country: 'BE',
    lat: 50.850,
    lng: 4.351,
    aliases: ['bruxelles', 'brussel'],
  },

  // Czech Republic & Slovakia
  prague: {
    name: 'Prague',
    country: 'CZ',
    lat: 50.075,
    lng: 14.437,
    aliases: ['praha', 'uhrineves'],
  },
  brno: {
    name: 'Brno',
    country: 'CZ',
    lat: 49.195,
    lng: 16.607,
    aliases: ['brno hub'],
  },
  bratislava: {
    name: 'Bratislava',
    country: 'SK',
    lat: 48.148,
    lng: 17.107,
    aliases: ['pressburg', 'danube hub'],
  },
};

/**
 * Strips diacritics, punctuation, converts to lower case, and collapses whitespace.
 */
export function normalizeLocationString(str: string): string {
  if (!str) return '';
  return str
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export interface LocationResolutionResult {
  lat: number;
  lng: number;
  status: 'resolved' | 'unresolved';
  source: string;
}

export interface ResolveLocationOptions {
  allowRemote?: boolean;
}

const locationCache = new Map<string, LocationResolutionResult>();

export function clearGazetteerCache(): void {
  locationCache.clear();
}

export function getGazetteerCacheSize(): number {
  return locationCache.size;
}

function matchesCandidate(normalizedQuery: string, candidate: string): boolean {
  const normCandidate = normalizeLocationString(candidate);
  if (!normCandidate) return false;
  if (normalizedQuery === normCandidate) return true;
  const escaped = normCandidate.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const regex = new RegExp(`(^|\\s)${escaped}(\\s|$)`);
  return regex.test(normalizedQuery);
}

/**
 * Resolves coordinates for an address or hub query using offline European Gazetteer,
 * in-memory cache, and optional Nominatim fallback.
 */
export async function resolveLocationCoordinates(
  query: string,
  options: ResolveLocationOptions = { allowRemote: true }
): Promise<LocationResolutionResult> {
  const normalized = normalizeLocationString(query);
  if (!normalized) {
    return { lat: 0, lng: 0, status: 'unresolved', source: 'empty' };
  }

  // 1. In-memory cache
  if (locationCache.has(normalized)) {
    return locationCache.get(normalized)!;
  }

  // 2. Offline European Freight Gazetteer lookup
  for (const [key, hub] of Object.entries(EUROPEAN_FREIGHT_HUBS)) {
    if (
      matchesCandidate(normalized, key) ||
      matchesCandidate(normalized, hub.name) ||
      hub.aliases.some((alias) => matchesCandidate(normalized, alias))
    ) {
      const resolved: LocationResolutionResult = {
        lat: hub.lat,
        lng: hub.lng,
        status: 'resolved',
        source: 'gazetteer',
      };
      locationCache.set(normalized, resolved);
      return resolved;
    }
  }

  // 3. Remote Nominatim fallback (skipped in tests and when allowRemote is false)
  if (options.allowRemote !== false && process.env.NODE_ENV !== 'test') {
    try {
      const url = `https://nominatim.openstreetmap.org/search?q=${encodeURIComponent(query)}&format=json&limit=1`;
      const response = await axios.get(url, {
        timeout: 2500,
        headers: { 'User-Agent': 'VectraPlatform-FreightRouter/1.0' },
      });
      if (Array.isArray(response.data) && response.data.length > 0) {
        const item = response.data[0];
        const res: LocationResolutionResult = {
          lat: parseFloat(item.lat),
          lng: parseFloat(item.lon),
          status: 'resolved',
          source: 'nominatim',
        };
        locationCache.set(normalized, res);
        return res;
      }
    } catch {
      // Fall through on timeout, network error, or rate-limiting
    }
  }

  // 4. Unresolved fallback
  const unresolved: LocationResolutionResult = {
    lat: 0,
    lng: 0,
    status: 'unresolved',
    source: 'none',
  };
  locationCache.set(normalized, unresolved);
  return unresolved;
}
