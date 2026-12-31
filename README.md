# My Project

An offline-first research tracker for **Accuracy, Stability and Efficiency of Numerical ODE Solvers: A Computational and Analytical Study.**

## What is included

- Six seeded milestones, 28 subtasks and 186 individually checkable roadmap tasks.
- Dashboard, milestones, active-milestone task list, resources, reports and a dedicated diary.
- IndexedDB persistence for task status, diary entries, time records, resources, settings and schedule history.
- Local calendar-day scheduling with 14-day base allocations, completion carry-forward and schedule-debt calculations. Completed milestone allocation and actual duration are snapshotted when completed.
- Diary timeline and monthly calendar, editable entries and automatic timestamps.
- Persistent start/pause/resume/stop timer and independent manual time records.
- Resource CRUD, URL validation, search and type filtering.
- Light/dark themes using the specified cobalt palette, OKLCH golden-angle states, accent selection, editable profile and configurable dates.
- Responsive container-based layouts, a collapsible desktop sidebar, a pinned active-milestone workspace with a distinct CURRENT state, and touch-friendly navigation.
- Refined desktop hover treatments, animated navigation state, touch-origin ripples, and reduced-motion-aware disclosure and page transitions.
- Section-specific Fibonacci-inspired geometry and subtle orbital backgrounds, kept behind readable content surfaces.
- A compact research-curve monogram, gradient progress indicators, and accessible, recoverable error notifications.
- Versioned JSON export and validated replace-on-import; local deletion requires typing `DELETE`.
- Installable PWA shell with SVG and 192px/512px PNG icons, responsive navigation and local in-app reminder.
- Reduced-motion support and SVG interface icons.

The app does not require accounts, a backend database or internet access for its local tracking features. Data is stored in this browser profile; it is not automatically backed up.

## Install and run

Requirements: Node.js 20+ and npm.

```sh
npm install
npm run dev
```

Open the local URL printed by Vite. Production files are built with:

```sh
npm run build
npm run preview
```

## Vercel deployment

Import this folder as a Vercel project. Use the defaults:

- Build command: `npm run build`
- Output directory: `dist`

The included `vercel.json` sends app routes to the PWA shell. HTTPS is provided by Vercel.

## PWA installation and offline use

Visit the HTTPS deployment in a supported browser and choose its install option. On Android, use the browser's **Install app** or **Add to Home screen** action; on desktop Chromium browsers, use the install icon in the address bar or browser menu. Open the app once while online so its shell can be cached. The service worker caches same-origin GET resources and the app falls back to the cached shell for offline navigation. Research data remains in IndexedDB and does not depend on the service worker cache.

## Configuration and integrations

`.env.example` documents optional public shortcut values and future integration variables. The shortcut URLs can also be edited in Settings; missing URLs are never fabricated.

Google Drive synchronization uses Google Identity Services with the `drive.file` scope. Configure `VITE_GOOGLE_CLIENT_ID` in the browser build. Gemini resource extraction is handled only by the server-side `/api/gemini` endpoint; configure `GEMINI_API_KEY` and `GEMINI_MODEL` as private Vercel environment variables. Do not use `VITE_` for either private credential or model configuration.

### Google Cloud Console

- Create or select a Google Cloud project and enable the Google Drive API.
- Configure an OAuth consent screen for External or Internal use.
- Add the `.../auth/drive.file` scope.
- Create a Web OAuth 2.0 client.
- Add local origins such as `http://localhost:5173` and `http://localhost:4173`, plus every deployed HTTPS origin, under Authorized JavaScript origins.
- The app creates a folder named `Research Tracker` and identifies it with application `appProperties`; it does not inspect or modify unrelated folders.

### Vercel

- Set `VITE_GOOGLE_CLIENT_ID` under Project Settings → Environment Variables for the browser build.
- Set `GEMINI_API_KEY` and `GEMINI_MODEL` as server-only variables.
- Redeploy after changing environment variables.
- `/api/gemini/status` checks real server configuration; `/api/gemini` requires a configured key and model.

Browser push notifications are not configured. The optional reminder is an in-app reminder shown while the application is open.

## Privacy and data safety

- Local-first: application records are stored in IndexedDB in the current browser profile.
- Exports omit API keys and OAuth credentials.
- Import validates the version, required data and task IDs, then asks before replacing local data.
- Clearing local data is separate from any cloud action. This build has no cloud data to delete.
- The app does not include third-party analytics, advertising, authentication or external font imports.
- Keep backups in a safe location. Clearing browser site data removes the local copy.

## Verification

`npm test` passes all five schedule cases. `npm run build` succeeds. The roadmap module contains 6 milestones, 28 subtasks and 186 tasks. Browser checks covered every section at 320px and 768px, plus mobile, laptop and large-desktop widths; no horizontal overflow was found. The pinned task context, desktop sidebar collapse, theme switching and recoverable error notification were exercised. IndexedDB persistence and the production service worker were verified. Google Drive, Gemini, browser notification delivery and cross-device conflict behavior have not been tested or implemented.
