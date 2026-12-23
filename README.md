# Web Alias — Browser Extension

Assign short aliases to URLs and navigate instantly via the address bar.

## 🚀 Features

- **Omnibox redirect** — Type `b <space> <alias>` in the address bar to instantly navigate
- **Popup UI** — Add, edit, delete, and search aliases with favicons
- **Import / Export** — Backup and restore aliases as JSON (Export now auto‑closes the popup)
- **Themes** — Follows system preference (dark/light) with manual toggle
- **Keyboard shortcut** — `Ctrl+Shift+S` to open the popup
- **Quick launcher** — `Alt+K` opens a spotlight-style box: type `gh` + Enter, or `cis` + Space + your search (no `b` needed)
- **Search‑engine aliases** — Use `%s` in an alias URL to perform a quick search (e.g. `google.com/search?q=%s`)
- **Compact grid view** — Toggle between list and grid layouts with the view‑mode button in the popup header
- **Smart Sorting & Analytics** — Automatically tracks usage so your most frequently used aliases bubble to the top, with options to sort by Recent or A-Z.


## 📖 Usage

- **Address bar:** Type `b` then press Space, then type your alias and Enter. For search aliases: `b` Space `cis` Space `your search` — the top line shows **listening…** once the alias is recognised
- **Quick launcher:** `Alt+K` → type an alias. Space after a search alias locks it into a chip and the rest is your query. `Tab` picks the highlighted alias, `Backspace` on an empty query unlocks it, `Enter` opens in a new tab, `Shift+Enter` replaces the current tab. Change the shortcut at `chrome://extensions/shortcuts`
- **Popup:** Click the extension icon (or `Ctrl+Shift+S`) to manage aliases
- **Add alias:** Click **Add** button or press `Ctrl+N` in the popup
- **Theme toggle:** Click the icon in the header to switch between System, Dark, and Light modes

---

## 🛠 Developer Instructions

### Build & Release

### Build & Release

To build the extension and generate marketplace‑ready zip files:

```bash
npm run build
```

This will:
1. Sync the version from `package.json` to both manifests.
2. Build the shared source into `dist/chrome/` and `dist/firefox/`.
3. Generate versioned zip files in the `releases/` directory.

### Loading in Chrome

1. Go to `chrome://extensions`
2. Enable **Developer mode**
3. Click **Load unpacked** → select `dist/chrome/`

### Loading in Firefox

1. Go to `about:debugging#/runtime/this-firefox`
2. Click **Load Temporary Add-on** → select `dist/firefox/manifest.json`

## 📂 Project Structure

```
src/                  # Shared source (both browsers)
  background.js       # Omnibox handler, launcher hotkey, install seed
  launcher/           # Quick launcher window
  popup/              # Popup UI
  utils/              # Storage, favicon, theme utilities
manifests/            # Browser-specific manifests
  chrome/             
  firefox/            
dist/                 # Build output (gitignored)
releases/             # Versioned zip files for marketplaces (tracked)
scripts/              # Build and asset generation scripts
```

## 🗺 Future Plans

- Google login for GDrive sync (import/export settings)
- Alias categories / folders
