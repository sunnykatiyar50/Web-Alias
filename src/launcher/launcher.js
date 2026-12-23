/**
 * launcher.js — Quick launcher opened by the "open-launcher" hotkey.
 * Type an alias to open it; for search aliases, Space locks the alias into a
 * chip ("CIS ▸") and the rest of the text becomes the search query.
 */

(function () {
  'use strict';

  const { isSearchAlias, resolveUrl, rankAliases, looksLikeUrl, withProtocol } = AliasMatch;
  const MAX_RESULTS = 8;

  const $input = document.getElementById('input');
  const $chip = document.getElementById('chip');
  const $chipIcon = document.getElementById('chip-icon');
  const $chipName = document.getElementById('chip-name');
  const $status = document.getElementById('status');
  const $results = document.getElementById('results');

  // Browser window the hotkey was pressed in; links open there.
  const originWindowId = Number(new URLSearchParams(location.search).get('win')) || null;

  let aliases = {};
  let locked = null;   // alias entry locked into the chip
  let results = [];
  let selected = 0;

  /* ── Helpers ── */

  function esc(s) {
    return String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }

  function iconUrl(a) {
    return a.favicon || AliasFavicon.getFaviconUrl(withProtocol(a.url.replace(/%s/g, '')), 32);
  }

  function setStatus(html) {
    $status.innerHTML = html;
  }

  /* ── Lock / unlock the alias chip ── */

  function lock(entry, query) {
    locked = entry;
    $chipName.textContent = entry.displayName || entry.alias;
    $chipIcon.src = iconUrl(entry);
    $chipIcon.onerror = () => { $chipIcon.style.display = 'none'; };
    $chipIcon.style.display = '';
    $chip.classList.toggle('chip--plain', !isSearchAlias(entry));
    $chip.classList.remove('hidden');
    $input.value = query || '';
    $input.placeholder = isSearchAlias(entry) ? `Search ${entry.displayName}…` : 'Press Enter to open';
    render();
  }

  function unlock() {
    const alias = locked.alias;
    locked = null;
    $chip.classList.add('hidden');
    $input.value = alias;
    $input.placeholder = 'Type an alias… (e.g. gh, or cis + Space + search)';
    render();
  }

  /* ── Rendering ── */

  function render() {
    const text = $input.value;

    if (locked) {
      const q = text.trim();
      const name = `<b>${esc(locked.displayName)}</b>`;
      if (!isSearchAlias(locked)) {
        setStatus(`↗ Enter opens ${name} <span>(not a search alias, typed text ignored)</span>`);
      } else if (q) {
        setStatus(`🔍 Search ${name} for <b>“${esc(q)}”</b>`);
      } else {
        setStatus(`<span class="listening">🔍 ${esc(locked.displayName)} ▸ listening</span> — type your search, then Enter`);
      }
      results = [];
      renderList();
      return;
    }

    const key = text.trim().toLowerCase();
    results = rankAliases(aliases, key).slice(0, MAX_RESULTS);
    selected = 0;

    const exact = aliases[key];
    const top = results[0];
    if (!key) {
      setStatus(`${Object.keys(aliases).length} aliases · most used first`);
    } else if (exact && isSearchAlias(exact)) {
      setStatus(`🔍 <b>${esc(exact.displayName)}</b> — press <kbd>Space</kbd> to search, or Enter for its home page`);
    } else if (exact) {
      setStatus(`↗ Enter opens <b>${esc(exact.displayName)}</b>`);
    } else if (top) {
      setStatus(`↗ Enter opens best match <b>${esc(top.displayName)}</b> (${esc(top.alias)})`);
    } else if (looksLikeUrl(key)) {
      setStatus(`↗ Enter opens <b>${esc(withProtocol(text.trim()))}</b>`);
    } else {
      setStatus(`No alias matches <b>${esc(text.trim())}</b>`);
    }
    renderList();
  }

  function renderList() {
    $results.innerHTML = '';
    results.forEach((a, i) => {
      const li = document.createElement('li');
      li.className = 'result';
      li.setAttribute('role', 'option');
      li.setAttribute('aria-selected', String(i === selected));

      const img = document.createElement('img');
      img.className = 'result__icon';
      img.alt = '';
      img.src = iconUrl(a);
      img.onerror = () => {
        const av = document.createElement('div');
        av.className = 'result__avatar';
        av.textContent = AliasFavicon.getInitials(a.displayName || a.alias);
        av.style.background = `hsl(${AliasFavicon.hashToHue(a.alias)},55%,45%)`;
        img.replaceWith(av);
      };

      const main = document.createElement('div');
      main.className = 'result__main';
      main.innerHTML = `<div class="result__name">${esc(a.displayName || a.alias)}</div>
        <div class="result__url">${esc(a.url)}</div>`;

      li.append(img, main);
      if (isSearchAlias(a)) {
        const badge = document.createElement('span');
        badge.className = 'result__badge';
        badge.textContent = '🔍 search';
        li.append(badge);
      }
      const alias = document.createElement('span');
      alias.className = 'result__alias';
      alias.textContent = a.alias;
      li.append(alias);

      li.addEventListener('mousedown', e => {
        e.preventDefault();
        if (isSearchAlias(a)) lock(a, ''); else open(a, '', e.shiftKey);
        $input.focus();
      });
      $results.append(li);
    });
    const sel = $results.children[selected];
    if (sel) sel.scrollIntoView({ block: 'nearest' });
  }

  function moveSelection(delta) {
    if (!results.length) return;
    selected = (selected + delta + results.length) % results.length;
    [...$results.children].forEach((li, i) => li.setAttribute('aria-selected', String(i === selected)));
    $results.children[selected].scrollIntoView({ block: 'nearest' });
  }

  /* ── Opening ── */

  async function navigate(url, replaceCurrent) {
    const winOpt = originWindowId ? { windowId: originWindowId } : {};
    try {
      if (replaceCurrent) {
        const [tab] = await chrome.tabs.query({ active: true, ...(originWindowId ? winOpt : { lastFocusedWindow: true }) });
        if (tab) await chrome.tabs.update(tab.id, { url });
        else await chrome.tabs.create({ url, ...winOpt });
      } else {
        await chrome.tabs.create({ url, ...winOpt });
      }
      if (originWindowId) await chrome.windows.update(originWindowId, { focused: true });
    } catch (e) {
      // Origin window closed meanwhile: open wherever the browser chooses
      await chrome.tabs.create({ url });
    }
    window.close();
  }

  async function open(entry, query, replaceCurrent) {
    await AliasStorage.incrementUsage(entry.alias);
    await navigate(resolveUrl(entry, query), replaceCurrent);
  }

  function submit(replaceCurrent) {
    if (locked) return open(locked, $input.value.trim(), replaceCurrent);

    const raw = $input.value.trim();
    const exact = aliases[raw.toLowerCase()];
    const target = exact || results[selected];
    if (target) return open(target, '', replaceCurrent);
    if (raw && looksLikeUrl(raw)) return navigate(withProtocol(raw), replaceCurrent);
  }

  /* ── Input handling ── */

  $input.addEventListener('input', () => {
    if (!locked) {
      // "cis " → lock alias into the chip, the rest becomes the query
      const m = $input.value.match(/^\s*(\S+)\s(.*)$/s);
      if (m) {
        const entry = aliases[m[1].toLowerCase()];
        if (entry) return lock(entry, m[2].replace(/^\s+/, ''));
      }
    }
    render();
  });

  $input.addEventListener('keydown', e => {
    switch (e.key) {
      case 'ArrowDown':
        e.preventDefault();
        moveSelection(1);
        break;
      case 'ArrowUp':
        e.preventDefault();
        moveSelection(-1);
        break;
      case 'Tab':
        e.preventDefault();
        if (!locked && results[selected]) lock(results[selected], '');
        break;
      case 'Backspace':
        if (locked && $input.selectionStart === 0 && $input.selectionEnd === 0) {
          e.preventDefault();
          unlock();
        }
        break;
      case 'Enter':
        e.preventDefault();
        submit(e.shiftKey);
        break;
      case 'Escape':
        e.preventDefault();
        if (locked) unlock(); else window.close();
        break;
    }
  });

  // Behave like a spotlight: closing when focus leaves the window.
  window.addEventListener('blur', () => setTimeout(() => { if (!document.hasFocus()) window.close(); }, 150));

  /* ── Init ── */

  // Keep the caret in the input: on load, after the window settles, and
  // whenever the window is (re)focused, e.g. the hotkey reusing an open launcher.
  function focusInput() {
    window.focus();
    $input.focus({ preventScroll: true });
  }
  focusInput();
  window.addEventListener('focus', () => {
    focusInput();
    $input.select();
  });

  (async function init() {
    await AliasTheme.initTheme();
    aliases = await AliasStorage.getAliases();
    render();
    focusInput();
    // Retry briefly: the window can receive OS focus a moment after load.
    [50, 150, 400].forEach(ms => setTimeout(() => {
      if (document.activeElement !== $input) focusInput();
    }, ms));
  })();
})();
