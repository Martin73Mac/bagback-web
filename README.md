# BagBack PWA 0.1.3 strict

Production-oriented BagBack PWA release with reminder-distance settings and a visible privacy-policy link.

## New in 0.1.3

- Added configurable **Arm distance** and **Alert distance**.
- Default reminder distances are **30 m arm** and **15 m alert**.
- Settings are stored locally on the device together with the existing BagBack state.
- Added foreground proximity-alert logic for current and forgotten bags during an active walk.
- A bag arms after the user moves beyond the arm distance, then alerts once when the user returns inside the alert distance.
- Added a prominent **Privacy policy** link to the public BagBack policy.
- Kept the visible web build version at the bottom of the page.
- Service-worker cache bumped to `bagback-shell-v4`.
- Maximum-strict mode now also adds vendored MapLibre runtime files to the first-party app-shell cache.

## iPhone limitation

The PWA can evaluate proximity only while it is running and receiving web geolocation updates. iOS may suspend location updates while the PWA is backgrounded or the phone is locked, so nearby alerts cannot be guaranteed in those states.

## Maximum-strict mode (recommended before public launch)

On Windows PowerShell, from this folder run:

```powershell
.\make-max-strict.ps1
```

The script downloads the pinned MapLibre GL JS `5.24.0` CSP JavaScript, worker and CSS into `vendor/`, rewrites BagBack to use those first-party files, removes UNPKG from the runtime CSP, updates the build marker to `0.1.3-max-strict`, updates the service worker vendor cache list, and regenerates `SHA256SUMS.txt`.

After it finishes, test the site and commit the generated `vendor/` directory with the runtime files.

## GitHub Pages deployment

For a clean public runtime deployment, commit at least:

- `index.html`
- `app.js`
- `styles.css`
- `service-worker.js`
- `manifest.webmanifest`
- `icons/`
- `vendor/` after running maximum-strict mode

Build helper files such as `make-max-strict.ps1` and `SHA256SUMS.txt` do not need to be published to the Pages repository.
