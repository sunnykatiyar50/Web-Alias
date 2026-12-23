/**
 * alias-match.js — Alias ranking + URL resolution shared by the omnibox
 * (background) and the quick launcher.
 * Exposes: globalThis.AliasMatch
 */

(function () {
  'use strict';

  function isSearchAlias(entry) {
    return !!entry && typeof entry.url === 'string' && entry.url.includes('%s');
  }

  function withProtocol(url) {
    return /^https?:\/\//i.test(url) ? url : 'https://' + url;
  }

  // Home page for a search alias opened without a query (avoids a literal "%s").
  function homeUrl(entry) {
    const bare = withProtocol(entry.url.replace(/%s/g, ''));
    try {
      return new URL(bare).origin;
    } catch (e) {
      return bare;
    }
  }

  // Final URL to open for an alias + optional query.
  function resolveUrl(entry, query) {
    if (isSearchAlias(entry)) {
      return withProtocol(query ? entry.url.replace(/%s/g, encodeURIComponent(query)) : homeUrl(entry));
    }
    return withProtocol(entry.url);
  }

  // Ranks aliases for a typed fragment: exact > prefix > alias contains > name contains,
  // ties broken by usage. Empty fragment returns all, most used first.
  function rankAliases(aliases, q) {
    q = (q || '').toLowerCase();
    const score = a => {
      const key = a.alias.toLowerCase();
      const name = (a.displayName || '').toLowerCase();
      if (key === q) return 0;
      if (key.startsWith(q)) return 1;
      if (key.includes(q)) return 2;
      if (name.includes(q)) return 3;
      return -1;
    };
    return Object.values(aliases)
      .map(a => ({ a, s: score(a) }))
      .filter(x => x.s >= 0)
      .sort((x, y) => x.s - y.s || (y.a.useCount || 0) - (x.a.useCount || 0))
      .map(x => x.a);
  }

  // Splits "cis payroll" into { key: 'cis', query: 'payroll', hasSpace, exact }.
  function parseInput(text, aliases) {
    const raw = text.replace(/^\s+/, '');
    const spaceIdx = raw.indexOf(' ');
    const hasSpace = spaceIdx !== -1;
    const key = (hasSpace ? raw.slice(0, spaceIdx) : raw).toLowerCase();
    const query = hasSpace ? raw.slice(spaceIdx + 1).trim() : '';
    return { raw, key, query, hasSpace, exact: aliases[key] || null };
  }

  // Treats input as a URL if it looks like one (no alias matched).
  function looksLikeUrl(raw) {
    return /^https?:\/\//i.test(raw) || (raw.includes('.') && !/\s/.test(raw));
  }

  globalThis.AliasMatch = { isSearchAlias, withProtocol, homeUrl, resolveUrl, rankAliases, parseInput, looksLikeUrl };
})();
