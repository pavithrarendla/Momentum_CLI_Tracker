# Momentum — Chrome Browser Extension (Manifest V3)

Tracks active browser tab domains accurately so Momentum can distinguish between `github.com`, `youtube.com`, `mail.google.com`, and `instagram.com` — without double-counting against the Windows desktop tracker.

## Privacy Guarantees

- Tracks **only** the currently active foreground tab in the focused browser window.
- Background open tabs **never** accumulate usage time.
- Persists **only** the website hostname (e.g., `github.com`) — never full URLs, query tokens, passwords, form inputs, or page text.

## Local Developer Installation (Chrome / Edge / Brave)

1. Open `chrome://extensions` in your browser.
2. Enable **Developer mode** in the top-right corner.
3. Click **Load unpacked** and select this `chrome-extension/` folder.
4. Click the Momentum extension icon in your toolbar.
5. In the Momentum web app, go to **Activity Tracking → Windows & Chrome Trackers** and generate a **Chrome Extension** device token.
6. Paste your API Base URL (e.g., `http://localhost:8000/api/v1`) and Device Token into the extension popup and click **Save & Connect**.

## Running Automated Extension Tests

```powershell
node --test chrome-extension/tests/tracker_core.test.mjs
```
