# BagBack PWA 0.1.2 strict

Production-oriented hardening of the BagBack iPhone/web PWA prototype.

## Security changes in 0.1.2

- Switched MapLibre 5.24.0 to its dedicated CSP build.
- Uses an explicit MapLibre CSP worker URL instead of creating an executable `blob:` worker.
- Removed `blob:` from `worker-src` and `child-src`.
- Added `script-src-attr 'none'` so HTML event-handler attributes cannot execute JavaScript.
- Keeps executable JavaScript limited to BagBack and the exact UNPKG origin needed by the pinned MapLibre package.
- OpenFreeMap is allowed for map resources but cannot provide executable JavaScript.
- Service-worker shell cache bumped to `bagback-shell-v3` so installed clients replace the previous shell.
- Added a Windows PowerShell helper for optional maximum hardening by vendoring MapLibre into the repository.
- Added a production publication checklist.

## Maximum-strict mode (recommended before public launch)

On Windows PowerShell, from this folder run:

```powershell
./make-max-strict.ps1
```

The script downloads the exact pinned MapLibre GL JS `5.24.0` CSP JavaScript, worker, CSS and license into `vendor/`, rewrites BagBack to use those first-party files, removes UNPKG from the runtime CSP, changes the version marker to `0.1.2-max-strict`, and regenerates `SHA256SUMS.txt`.

After that, test the app and commit the generated `vendor/` directory together with the rest of the site.

## Runtime network access after maximum hardening

- BagBack application code: only from your GitHub Pages site.
- MapLibre executable code: only from your GitHub Pages site.
- OpenFreeMap: map styles/data only.
- Privacy-policy navigation: opens the separate BagBack privacy-policy site when the user taps the link.

## iPhone limitation

As with previous PWA builds, iOS can suspend web geolocation while BagBack is in the background or the phone is locked. Nearby reminders therefore cannot be guaranteed while the PWA is suspended.

## GitHub Pages deployment

1. Apply maximum-strict mode if desired (recommended).
2. Test locally/online on a real iPhone.
3. Upload all files in this folder to the root of `bagback-web`.
4. Publish GitHub Pages from protected `main` and `/ (root)`.
5. Open the Pages URL once online on installed iPhones so the new `bagback-shell-v3` service worker can replace the older shell.

See `PRODUCTION_CHECKLIST.md` and `SECURITY.md` before launch.
