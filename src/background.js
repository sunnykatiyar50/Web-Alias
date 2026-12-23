/**
 * background.js — Service worker (Chrome) / background script (Firefox).
 * Handles omnibox alias resolution and keyboard shortcut commands.
 */

// Shared matching logic. Chrome's service worker loads it here; Firefox lists it
// before this file in the manifest's background scripts.
if (typeof importScripts === 'function') importScripts('utils/alias-match.js');

/* ── Storage helpers (duplicated lightly to avoid ES module issues in SW) ── */

async function getAliases() {
  const data = await chrome.storage.local.get('aliases');
  return data.aliases || {};
}

async function incrementUsage(aliasKey) {
  const aliases = await getAliases();
  if (aliases[aliasKey]) {
    aliases[aliasKey].useCount = (aliases[aliasKey].useCount || 0) + 1;
    aliases[aliasKey].lastUsed = Date.now();
    await chrome.storage.local.set({ aliases });
  }
}

/* ── Omnibox ─────────────────────────────────────────────── */

// Chrome renders XML markup (<match>, <dim>, <url>) in omnibox descriptions and
// requires the rest to be XML-escaped. Firefox shows plain text only.
const IS_FIREFOX = typeof browser !== 'undefined';

function esc(s) {
  if (IS_FIREFOX) return String(s);
  return String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}
const tag = (name, s) => (IS_FIREFOX ? esc(s) : `<${name}>${esc(s)}</${name}>`);
const hl = s => tag('match', s);
const dim = s => tag('dim', s);
const urlTxt = s => tag('url', s);

const { isSearchAlias, resolveUrl, rankAliases, parseInput, looksLikeUrl } = AliasMatch;

const DEFAULT_HINT = 'Type an alias (e.g. "gh"). Search aliases: alias, Space, then your search.';

function setHint(description) {
  chrome.omnibox.setDefaultSuggestion({ description });
}

chrome.omnibox.onInputStarted.addListener(() => setHint(esc(DEFAULT_HINT)));
chrome.omnibox.onInputCancelled.addListener(() => setHint(esc(DEFAULT_HINT)));

// Suggestions + live status line as the user types
chrome.omnibox.onInputChanged.addListener(async (text, suggest) => {
  const aliases = await getAliases();
  const { raw, key, query, hasSpace, exact } = parseInput(text, aliases);

  // Nothing typed yet: hint + most-used aliases
  if (!raw) {
    setHint(esc(DEFAULT_HINT));
    suggest(rankAliases(aliases, '').slice(0, 6).map(toSuggestion));
    return;
  }

  // "cis …" — alias is locked in, now collecting the search text
  if (hasSpace && exact) {
    if (isSearchAlias(exact)) {
      setHint(query
        ? `🔍 Search ${hl(exact.displayName)} for: ${hl(query)}`
        : `🔍 ${hl(exact.displayName)} ▸ listening… ${dim('type your search, then Enter')}`);
    } else {
      setHint(`↗ Go to ${hl(exact.displayName)} ${dim('(not a search alias, extra text ignored)')}`);
    }
    suggest([]);
    return;
  }

  const ranked = rankAliases(aliases, key);
  const top = exact || ranked[0];

  if (!top) {
    setHint(`No alias matches ${hl(raw)}`);
  } else if (isSearchAlias(top) && top === exact) {
    setHint(`🔍 ${hl(top.displayName)} ${dim('— press Space, then type your search (Enter opens home page)')}`);
  } else if (top === exact) {
    setHint(`↗ Go to ${hl(top.displayName)} ${dim('—')} ${urlTxt(top.url)}`);
  } else {
    setHint(`↗ Enter opens ${hl(top.displayName)} ${dim(`(${top.alias})`)} ${urlTxt(top.url)}`);
  }

  suggest(ranked.filter(a => a !== top).slice(0, 6).map(toSuggestion));
});

function toSuggestion(a) {
  const label = isSearchAlias(a)
    ? `🔍 ${hl(a.alias)} ${esc(a.displayName)} ${dim('· search')}`
    : `${hl(a.alias)} ${esc(a.displayName)} ${dim('—')} ${urlTxt(a.url)}`;
  return { content: a.alias, description: label };
}

// Navigate when user presses Enter (or picks a suggestion)
chrome.omnibox.onInputEntered.addListener(async (text, disposition) => {
  const aliases = await getAliases();
  const { raw, key, query, exact } = parseInput(text.trim(), aliases);
  const entry = exact || rankAliases(aliases, key)[0];

  let url;
  if (entry) {
    url = resolveUrl(entry, query);
    await incrementUsage(entry.alias);
  } else if (looksLikeUrl(raw)) {
    url = AliasMatch.withProtocol(raw);
  } else {
    return;
  }

  switch (disposition) {
    case 'newForegroundTab':
      chrome.tabs.create({ url });
      break;
    case 'newBackgroundTab':
      chrome.tabs.create({ url, active: false });
      break;
    default:
      chrome.tabs.update({ url });
  }
});

/* ── Quick Launcher (hotkey, no "b" needed) ───────────────── */

const LAUNCHER_W = 640;
const LAUNCHER_H = 420;
let launcherWindowId = null;

async function openLauncher() {
  // Reuse an open launcher instead of stacking windows
  if (launcherWindowId !== null) {
    try {
      await chrome.windows.update(launcherWindowId, { focused: true });
      return;
    } catch (e) {
      launcherWindowId = null;
    }
  }

  // Centre over the browser window the user is working in, and remember it so
  // the launcher opens links there.
  const origin = await chrome.windows.getLastFocused().catch(() => null);
  const opts = {
    url: chrome.runtime.getURL('launcher/launcher.html') + (origin ? `?win=${origin.id}` : ''),
    type: 'popup',
    width: LAUNCHER_W,
    height: LAUNCHER_H,
    focused: true
  };
  if (origin && origin.width) {
    opts.left = Math.round(origin.left + (origin.width - LAUNCHER_W) / 2);
    opts.top = Math.round(origin.top + Math.min(120, (origin.height - LAUNCHER_H) / 3));
  }
  const win = await chrome.windows.create(opts);
  launcherWindowId = win.id;
  // Some OSes (notably Windows) can leave a newly created popup behind the
  // active window; ask again so it reliably gets keyboard focus.
  chrome.windows.update(win.id, { focused: true }).catch(() => {});
}

chrome.windows.onRemoved.addListener(id => {
  if (id === launcherWindowId) launcherWindowId = null;
});

chrome.commands.onCommand.addListener(command => {
  if (command === 'open-launcher') openLauncher();
});

/* ── Export Handler ────────────────────────────────────── */

let currentExportFilename = null;

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (message.type === 'DOWNLOAD_JSON') {
    try {
      currentExportFilename = message.filename;
      
      const b64 = btoa(unescape(encodeURIComponent(message.json)));
      const dataUrl = 'data:application/json;base64,' + b64;
      
      chrome.downloads.download({
        url: dataUrl,
        filename: currentExportFilename
        // saveAs is intentionally omitted because calling it from a background script 
        // without a trusted user click token causes it to aggressively fail on Firefox and Chrome alike.
      }, (downloadId) => {
        if (chrome.runtime.lastError) {
          sendResponse({ ok: false, error: chrome.runtime.lastError.message });
        } else {
          sendResponse({ ok: true, downloadId });
        }
      });
    } catch (err) {
      sendResponse({ ok: false, error: err.message });
    }
    return true; // async
  }
});

if (chrome.downloads && 'onDeterminingFilename' in chrome.downloads) {
  chrome.downloads['onDeterminingFilename'].addListener((item, suggest) => {
    if (item.byExtensionId === chrome.runtime.id && currentExportFilename) {
      suggest({ filename: currentExportFilename, conflictAction: 'overwrite' });
      currentExportFilename = null;
    } else {
      suggest();
    }
  });
}

/* ── Install / Update ────────────────────────────────────── */

chrome.runtime.onInstalled.addListener((details) => {
  if (details.reason === 'install') {
    // Seed with example alias
    chrome.storage.local.get('aliases', (data) => {
      if (!data.aliases || Object.keys(data.aliases).length === 0) {
        chrome.storage.local.set({
          aliases: {
            gh: {
              displayName: 'GitHub',
              alias: 'gh',
              url: 'https://github.com',
              favicon: 'https://www.google.com/s2/favicons?domain=github.com&sz=32',
              createdAt: Date.now()
            }
          }
        });
      }
    });
  }
});

