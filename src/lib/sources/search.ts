import 'server-only';

/**
 * Website search providers whose terms permit programmatic use via an API key.
 * (No scraping of search engines or Google Maps.)
 */
export interface SearchResult {
  url: string;
  title: string;
  snippet: string;
}

export interface SearchProvider {
  id: 'brave_search' | 'google_cse';
  label: string;
  search(query: string): Promise<SearchResult[]>;
}

export function braveSearch(apiKey: string): SearchProvider {
  return {
    id: 'brave_search',
    label: 'Brave Search API',
    async search(query) {
      const u = new URL('https://api.search.brave.com/res/v1/web/search');
      u.searchParams.set('q', query);
      u.searchParams.set('country', 'SI');
      u.searchParams.set('count', '10');
      const res = await fetch(u, { headers: { 'X-Subscription-Token': apiKey, Accept: 'application/json' }, signal: AbortSignal.timeout(15000) });
      if (!res.ok) throw new Error(`Brave Search API returned ${res.status}`);
      const data = await res.json();
      return (data?.web?.results ?? []).map((r: any) => ({ url: r.url, title: r.title ?? '', snippet: r.description ?? '' }));
    },
  };
}

export function googleCse(apiKey: string, cx: string): SearchProvider {
  return {
    id: 'google_cse',
    label: 'Google Programmable Search (Custom Search JSON API)',
    async search(query) {
      const u = new URL('https://www.googleapis.com/customsearch/v1');
      u.searchParams.set('key', apiKey);
      u.searchParams.set('cx', cx);
      u.searchParams.set('q', query);
      u.searchParams.set('gl', 'si');
      u.searchParams.set('num', '10');
      const res = await fetch(u, { signal: AbortSignal.timeout(15000) });
      if (!res.ok) throw new Error(`Google Custom Search API returned ${res.status}`);
      const data = await res.json();
      return (data?.items ?? []).map((r: any) => ({ url: r.link, title: r.title ?? '', snippet: r.snippet ?? '' }));
    },
  };
}
