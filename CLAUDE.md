# فصاحة (Fasaha): project guide for Claude

Arabic eloquence and voice trainer. It is a single-page web app (Arabic, RTL), and a native iPhone/iPad app built in Xcode wraps it.
The owner speaks Omani Arabic and is not a developer. Talk to them in Arabic, keep it short and plain, and ask only for what you cannot do yourself.

## Layout
- `v4/src/js/*.js` holds the modules. `v4/build.py` joins them into one IIFE in file-name order. Styles are in `v4/src/styles.css` and `additions.css`.
- `python3 v4/build.py` uses only the standard library and writes to the repo root:
  - `fasaha-app.html` is one self-contained page. **The iOS app bundles this file**: copy it to `ios/Fasaha/Web/index.html`.
  - `site/fasaha/` is the installable web app: index.html, sw.js and the manifest. Its icons are committed there.
  - `fasaha.html` is the Claude artifact page. `fasaha-pwa.zip` is the zipped web app.
- `VERSION` is in `v4/build.py`. The footer label «نسخة ٤٫٣» is in `v4/src/js/60-ui.js`.
- Never edit built HTML by hand. The CSP only allows the inline script whose sha256 the build computes, so edit `v4/src` and rebuild.
- `ios/` is the Xcode project; see `IOS_PLAN.md`. `ios-assets/AppIcon-1024.png` is the app icon (1024 px, RGB, no alpha).

## Rules that must hold
- Text from the AI, from files or from the network is always inserted as text (the `h()` helper or `textContent`), never parsed as HTML.
- Gemini calls:
  - Use REST `generateContent` on `generativelanguage.googleapis.com`.
  - Send the key in the `x-goog-api-key` header, with `credentials: 'omit'` and `cache: 'no-store'`.
  - Skip busy models (503) and remember them for 10 minutes (`v4/src/js/50-ai.js`).
  - Keys start with `AQ.` (new format) or `AIza` (classic).
- The owner's Gemini key lives only on their device, under `localStorage`/`sessionStorage` key `fasaha.gkey`, and is left out of backups.
  - **Never** write it to any file, test, log, commit or chat message.
  - Tests use fake keys.
- Native wrapper contract: the app injects `window.fasahaNative = {platform:'ios', version}` at document start. `isNative()`/`isStandalone()` in `v4/src/js/00-util.js` then hide the "install on your device" hints.
- Storage is per origin. The iOS app serves the page from `fasaha://localhost/index.html`. Never change that scheme or host, or users lose their progress.

## Web tests
They need Node and Playwright (`npm i -g playwright && npx playwright install chromium`). Serve `site/`, then run:
```
python3 v4/build.py
(cd site && python3 -m http.server 8765 --bind 127.0.0.1) &
cd v4/test && export NODE_PATH=$(npm root -g)
node e2e.js            # 23 tests, Gemini is mocked
node smoke.js && node csp-check.js && node content-check.js && node native-check.js
```
`real-probe.js` and `ui-probe.js` call the real API and read a key from the `GKEY` env var. Never store that key.

## Web deploy
GitHub Pages serves branch `gh-pages` of `gray-rixx101/-arabic-university-math` at https://gray-rixx101.github.io/-arabic-university-math/. To deploy, copy `site/fasaha/*` to the root of that branch. Branch `main` is an unrelated math site; leave it alone.
