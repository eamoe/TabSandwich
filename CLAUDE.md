# CLAUDE.md

Guidance for Claude Code (or any AI collaborator) working in this repo.

**Playbook:** eamoe/development-playbook@v0.2.0 · **Modules:** A (UI), B (stored data), C (Chrome Web Store listing) · **Deviations:** none.

**Roadmap** (the plan of record, CORE-3.1): "Tab Sandwich Roadmap 2026–27" in Claude Docs, not in this repo (the owner's choice, 2026-10-04); it's updated before scope changes in code. CORE-6.10 covers only docs that describe the code, so this isn't a deviation.

Where things stand (current release and stage, what's waiting on whom, the next step): `PROGRESS.md`, updated in each commit
(CORE-6.8). The commit a pull request ends with, the release commit above all, writes it for **after the merge**: waiting
on the merge, the tag and the Store review, then the step after them; never "waiting on the OK to push", which is stale as
soon as the PR opens. Nothing is committed, and no PR opened, just to bring it up to date: a later fact (the date a
release went live) goes on the roadmap, and into `PROGRESS.md` with the next real commit.

## What this is

Tab Sandwich — a Chrome Manifest V3 extension for saving, organizing, and
revisiting browser tabs. A toolbar popup plus a small background worker,
category tagging with color coding, a "Waiting" reminder for categories you read later (others are kept), drag-to-reorder,
saving a whole window at once,
keyboard shortcut to open. Everything is stored locally via
`chrome.storage.local` — there is no server, no sync, no analytics.

## Architecture

TypeScript, built with Vite, no state library. Since v3.0 the screens are
Preact (a ~4 KB component library): every screen is a `.tsx` component in
`src/ui/`, styled with CSS modules and the shared tokens.
Each page has its own folder and entry: `popup/popup.html` points straight
at `src/popup.ts`, `sidepanel/sidepanel.html` at `src/sidepanel.ts` (the same
app, told which `surface` it's on), `library/library.html` at `src/library.ts`,
`welcome/welcome.html` at `src/welcome.ts`. Since v4.0 the
background worker (`src/background.ts`, always `dist/background.js`, the name
the manifest uses) runs beside them; it shares the domain and storage modules,
so nothing it imports may touch the DOM. Several parts of the extension can now
be open and writing at once: `withStorageLock` is shared by all of them, and
each screen refreshes itself when another one changes the library. `pnpm build`
type-checks with `tsc` (Vite itself
doesn't), then Vite bundles everything into `dist/` and copies in
`manifest.json`, `images/` and `_locales/`. `dist/` is the complete, loadable extension —
the folder you load unpacked, the one the robot tests run against, and the
one the release zip is made from.

```
src/
  types.ts              SavedTab, TabGroup (a saved window), Settings, ThemeChoice, SortOrder
  storage/
    chromeStorage.ts     chrome.storage.local wrappers, DEFAULT_SETTINGS, StorageWriteError on a rejected write;
                            onLibraryChanged: another part of the extension changed the library (each write
                            says who made it, so a screen never reacts to its own);
                            tabs and saved windows (or tabs and settings) written together in one write when a change touches both;
                            the last "What's new" version seen, since when opens are counted and the cleanup tip's
                            "Not now" date — kept apart from Settings so backups can't revive them
    migration.ts          one-time legacy-localStorage → chrome.storage.local migration
    upgrade.ts            versioned data upgrades: schema version stamp, ordered migration steps,
                            backup before writing, original restored if anything fails (version 2 = v3.2: saved windows; 3 = v3.3: which categories age)
    writeQueue.ts          withStorageLock — serializes every read-modify-write cycle against
                            chrome.storage.local, across every page and the worker (Web Locks),
                            so two overlapping mutations can't lose one's update
  domain/
    TabRepository.ts      add (one or many, optionally as a saved window)/edit/delete (one or many)/restore/reorder saved tabs,
                           move into or out of a saved window (tabsWithPlaced: the order a drop writes, pure, so a drag can show it first), move many into a category (each with its Undo), refresh from the page (+ its undo), pin/unpin, into a category from the right-click menu (placeInCategory), reminders (set in editTab, ended by opening a due tab, marked once sent), archive/restore (one or many), notes (tidyNote), titles at most 300 characters however they arrive (tidyTitle), counting opens (recordOpen), duplicate detection,
                           ids are crypto.randomUUID() (never derived from Date.now())
    CategoryRepository.ts add/rename/remove/reorder categories (categoriesWithPlaced: a drop's order, pure), color palette, "Uncategorized" sentinel; removing one
                            releases its tabs (archived too) to Uncategorized, restoreCategory is its Undo
    GroupRepository.ts    saved windows: rename, open/closed, break apart (+ Undo); archiving one is archiving its tabs
    windowSave.ts          "Save all tabs in this window": which open tabs are new, what's skipped and why
                            (already saved, in the archive, browser pages), which tabs "Close" may close — pure
    reminders.ts           when a reminder comes (9:00 by the calendar), which are due, which are still to send, the next one — pure
    whatsNew.ts            when the "What's new" note shows (feature releases only, never on a fresh install) — pure
    suggest.ts             category suggestions: where pages sharing most of a new page's address went
                            (the two newest agreeing, else the most common) — pure, from your library alone
    search.ts              fuzzy-match scoring for search (titles, addresses, notes; category and saved-window
                            names by word start) — pure, no DOM/chrome.* references,
                            so an omnibox or service-worker search can reuse it unchanged
    backup.ts              export/import JSON: hand-rolled shape validation (no schema lib),
                            merge (additive, dedupes by URL) vs. replace (full overwrite), saved windows
                            with fresh ids (format 2; format-1 files still import) — pure
    BackupRepository.ts    applies an import under the storage lock and keeps a snapshot for Undo
    SettingsRepository.ts  a fresh install's settings, written once with its starter categories in its language (seedStarterSettings); theme, sort, what the toolbar icon opens and whether it shows a count, the waiting days and which categories age; clamps the day count to 1–365
  worker/
    install.ts             installed or updated: settles "What's new" on a fresh install, upgrades stored data,
                            writes a fresh install's starter categories in Chrome's language, builds the right-click menu, opens the welcome page (fresh installs only)
    contextMenu.ts         "Save to Tab Sandwich" › your categories, rebuilt when they change, and "Open library" on the
                            toolbar icon's own menu; saves the link or page,
                            titled with the link's own words (readLinkText, run in the page at that moment); a link already saved moves to the category picked
    omnibox.ts             the address bar's "ts": suggestions from the app's own search, opening the pick, the library when nothing's found
    reminders.ts           one alarm for the earliest reminder, rebuilt from storage; sends each once, notifying only if allowed;
                            a notification's click opens the tab, or the library on Waiting when several came together
    toolbar.ts             what the toolbar icon opens, set again each time Chrome starts
    badge.ts               the toolbar badge: the waiting count, if turned on (recounted hourly, since tabs age with nothing else happening),
                            and ✓, ✓✓ (already there) or ! flashing after a save, with no popup open to say so, the count coming back after it
  util/
    errors.ts               writeErrorMessage — turns a caught error into the text shown to the user
    url.ts                 normalizeUrl, urlsMatch (duplicate detection), isSupportedTabUrl
    time.ts                daysSince, isOutdated
    notifications.ts       the optional "notifications" permission, as Chrome's calls want it
    feedback.ts            the feedback form's link (Google Forms), with Chrome's language and the version filled in — opened only by the person
    openLibrary.ts         goes to the library's open tab, or opens it, optionally on a search (?q=) or on Waiting (?show=waiting)
    favicon.ts             localFaviconUrl — builds a chrome-extension://…/_favicon/ URL so
                            icons come from Chrome's local favicon cache, never the page's own site
    iconInk.ts             whether an icon is one dark/mid-gray or one light color on transparency (GitHub's cat,
                            Chrome's gray globe),
                            from its pixels — so the tile can flip it where it would vanish — pure
  ui/                       Preact screens and building blocks of the v3.0 look
    tokens.css              every color/shadow/size, light + dark; "System" = no data-theme attribute
                            (CSS follows the OS, even while open), Light/Dark = data-theme on <html>
    base.css                page-level basics (body, color-scheme, focus ring, reduced motion, .visually-hidden)
    popup.css               the toolbar popup's size; every other page fills what it's given
    sidepanel.css           the side panel's: as tall as the window
    startApp.ts             starts the app on the popup or panel page: fresh install → migrate → upgrade → theme → render
    controls.module.css     buttons, fields, the color dot — shared by several components
    theme.ts                applyTheme — stamps or clears data-theme from the stored ThemeChoice
    strings.ts              the text in Chrome's language: picks a dictionary from locales/, the locale for dates and
                             sorting, categoryLabel (only "Uncategorized" is translated; it's stored in English)
    locales/                one dictionary per language, key for key: en.ts is the source every other one translates
                             (a count is a whole sentence per plural form; "{}" marks a key cap or field in a sentence)
    i18n.ts                 which dictionary Chrome's language gets (Chrome's own _locales rule), plural rules, "{}" slots — pure
    Slotted.tsx             a sentence with a key cap or a field inside it, wherever the language puts it
    usePointerDrag.ts       dragging a row to a new place with the mouse, a pen or a finger (the app's own, not the browser's drag and drop):
                             picked up after a few pixels (a finger: after holding still 250 ms), a copy follows the pointer, the rows slide apart to show where it
                             lands (the owner shows the list in that order), the list scrolls at its edges, Escape puts it back;
                             rows measured once per change, moved only by transforms. The tab list and Settings › Categories use it
    dragModel.ts            its pure rules: which row and half the pointer is over (no dead space between rows), edge-scroll
                             speed, when a press becomes a drag (and when a finger's hold gives way to a scroll) — logic-tested
    pageLanguage.ts         each page's lang and tab name, which the HTML can only say in English
    useShortcut.ts          the keyboard shortcut that opens the popup, read from Chrome (Settings and the first-run tips)
    useMenuPlacement.ts     floating menus (sort, a saved window's ⋯) placed against the window: below, or above
                            when the popup is too short, never clipped by the list
    Icon.tsx                the stroke icon set (decorative; the control holding it carries the name)
    Logo.tsx                the app's mark in the purple header: the icon without its tile, colors from tokens
    SiteIcon.tsx            a site's icon from Chrome's local cache, on a plain tile (light) or the site's tint (dark), a tinted first letter without one;
                             a one-color icon that would vanish on the theme's tile is flipped (util/iconInk.ts)
    CategoryPicker.tsx      native <select> with the chosen category's color dot (and a sparkle while it's a suggestion)
    Toast.tsx / toastStore.ts  the one bottom toast (Undo or error; across the popup and panel, sized to its message on the
                             library's wide page); a tiny store any screen can call; ToastSpace makes
                             room for it at the end of each screen while it shows, so it never covers the last row
    main/                   the main screen
      App.tsx               root of the whole popup ("/" and Ctrl/⌘+Z work anywhere on its main screen): loads the library, owns filter/search/highlight
                             and which screen shows; the main screen is hidden (not unmounted) while
                             Settings is open, so it keeps your place; re-applies the stored theme
      useLibrary.ts         loads tabs + settings + storage use (+ open-counting and tip dates) for both screens;
                             only the newest load paints; reloads by itself when another part of the extension changes them,
                             and says when that brought a new tab, so the panel can show it
      useActiveTab.ts       the page the save card describes (re-read on tab switch; Save re-reads)
      Header.tsx            logo (hops on each new save), search, + (add link manually), Open in, gear
      OpenMenu.tsx          the popup's Open in menu: side panel, library (in the panel, the header just opens the library)
      SaveCard.tsx          the page on its own row; category picker + Save below; feedback on the button; in the side panel,
                             which can't see the page without the "tabs" permission, the first Save asks for it;
                             on a page already saved: "Saved N days ago · Show" on its line and Update instead of Save
                             ("In your archive · Restore" for an archived one); "Add a note" before saving; a new page's
                             picker starts on its suggested category (a sparkle until you pick)
      SaveWindow.tsx        the save card's last line: save every tab in the window (asks for the optional
                             "tabs" permission the first time), what was saved and skipped, Close the saved tabs;
                             with nothing new but pages in the archive, says so and offers Restore (one line, then "Restored N tabs")
      useWindowTabs.ts      the window's open tabs, kept current, and whether that permission is granted
      ManualForm.tsx        add a link by hand (with an optional note), shown in place of the save card; an already-saved
                             link offers Open (an archived one, Restore)
      FilterPills.tsx       All / Waiting / category / Archived pills, plus the storage-nearly-full warning
      SortMenu.tsx          the sort button pinned at the end of the pill row, and its floating menu
      SelectionBar.tsx      the Select button after it, and the bar that takes the filter row's place while selecting
                             (count, Select all, Move to…, Archive, ✕; on Archived: Restore, Delete for good) at the same height, so the popup never resizes
      EmptyStates.tsx       the first-run welcome and tips, "no saved tabs match" (offering the archive when it has a match),
                             "everything's in the archive", and the "What's new" note
      TabList.tsx / TabRow.tsx  the list: tinted, outlined rows (buttons Edit · Archive · Pin on hover or keyboard focus,
                             Pin last so it takes the pin mark's place); edit form; drag to reorder (usePointerDrag: while a tab is
                             in hand the list shows it where it will land, in the order placeTab writes; a saved window lights up
                             when it will go in); entrance motion;
                             the list's keys (arrows, Enter, E, P to pin, Delete, Alt+arrows to move, → ← for windows, Space to pick
                             while selecting, Escape), one Tab stop; rows become checkboxes while selecting
      GroupRow.tsx          a saved window's row (a small stack): opens to show its tabs; ⋯ menu; rename in place
      listModel.ts          pure list rules (filter options and order, filtering (the archive only on its own pill), sorting, site names, saved windows
                             in the list and each tab's window name, random window names, pinned tabs first, the cleanup tip's tabs (staleKeptTabs), where a move or drop takes a tab: into or out of a window,
                             never across the pinned line) — logic-tested
    settings/               the Settings screen: four tabs in an underlined bar (arrow keys move between them)
      SettingsScreen.tsx    header with Back, the tab bar, the panel; opens at least as tall as the main
                             screen so the popup window doesn't resize
      GeneralTab.tsx        Light/Dark/System, what the toolbar icon opens, the waiting count on the icon, reminder notifications on or off, keyboard shortcut and the list's keys, storage meter
      CategoriesTab.tsx     add, rename (click the name), move, remove (in use: asks in the row first; Undo from the toast),
                             drag (usePointerDrag; shown in the order categoriesWithPlaced gives, which is what's written); the days field and the moon's legend above the list; the ☾ on each row (its tabs age
                             and show as Waiting, or are kept), Uncategorized's own row (☾ only); color strip, question
                             and messages stay within or float over the row so nothing shifts
      BackupTab.tsx         export, import with Merge / Replace all / Cancel, Undo from the toast
      AboutTab.tsx          version, local-only promise, "Tell us" (the feedback form: a better word, or an idea), privacy policy and source links
    library/                the full-page library
      Library.tsx           top bar, sidebar, sortable table (only the rows in view are drawn; in a narrow window Opened,
                             then Site, step aside so titles keep room), bulk editing, cleanup tip;
                             the popup's own selection bar; Settings as a centered column beside the sidebar, its add and edit forms in a panel over the
                             table so nothing moves, closed by a click outside or Escape; each at an address of its own (#settings, #add, #edit/…)
      libraryModel.ts       pure: its filters (saved windows too), column sorting, sidebar counts, which rows are in view — logic-tested
      library.css           fills the tab; the table scrolls, not the page
    welcome/
      Welcome.tsx           the one page shown after a fresh install: pin it, save a page, the shortcut, the local-only promise
  vite-env.d.ts             types for non-code imports, e.g. *.module.css
  popup.ts                  entry point of the toolbar popup
  sidepanel.ts              entry point of the side panel
  library.ts                entry point of the full-page library
  welcome.ts                entry point of the welcome page
  background.ts             entry point of the background worker: registers its listeners, the work is in worker/

popup/popup.html               just the mount point for the Preact app
sidepanel/sidepanel.html       the same, for the side panel
library/library.html           the same, for the full-page library
welcome/welcome.html           the same, for the welcome page
_locales/                      the manifest's own words in each language (its summary, the shortcut's name), one folder
                                per dictionary in src/ui/locales/; the name "Tab Sandwich" is never translated
manifest.json                  MV3 manifest — permissions kept to activeTab + storage + favicon + contextMenus + scripting + sidePanel + alarms;
                                "tabs" only as an optional permission, asked for when you first save a whole window or save from the side panel;
                                "notifications" the same, asked for with the first reminder
release-notes/                 vX.Y.Z.md per release, added in its pull request; the release workflow publishes it
                                as the GitHub release's notes (and refuses a tag without one)
branding/                      the icon's drawings: icon.svg (128 px Store icon, with the Store's margin; cropped
                                to its tile for 48 px), icon-32.svg and icon-16.svg (redrawn on whole pixels,
                                filling the square like other toolbar icons), mark.svg (no tile, for purple)
images/                        the icons Chrome shows — rendered from branding/ by `pnpm icons`, never edited by hand
dist/                          build output (the loadable extension) — gitignored, never commit this
vite.config.ts                 build: bundles each page and the worker, copies manifest + icons + _locales into dist/
tests/unit/                    logic tests (Vitest, plain Node, in-memory chrome.storage fake) and
                                component tests (*.test.tsx, simulated DOM via happy-dom)
tests/e2e/                     robot tests (Playwright): real Chromium loads dist/, clicks through
                                the popup, and runs an accessibility scan (axe) in light and dark; each test
                                starts as a fresh install (the fixture closes the welcome page unless asked not to)
tests/visual/                  approved screenshots: every screen in light and dark, compared pixel for
                                pixel (playwright.visual.config.ts); baselines in __screenshots__/. Also
                                languages.spec.ts: every screen in each language, with no English left and
                                everything fitting, English included (Linux Chromium takes Chrome's language
                                from LANGUAGE, so only these Docker runs can; its "English left" check,
                                tests/e2e/englishLeft.ts, also guards every Store screenshot)
tests/store/                   not tests: render the Chrome Web Store screenshots in every language into
                                store-assets/<language>/ (`pnpm store:screenshots`; samples.ts has each language's words
                                and sample library), film the demo video into store-assets/video/ (`pnpm store:video`,
                                never committed), and render the icons into images/ (`pnpm icons`)
store-listing/                 the Store's detailed description, one file per language (<language>.txt), pasted into
                                the dashboard (PUBLISHING.md)
scripts/visual-docker.sh       runs the screenshot comparisons in Playwright's Docker image, like CI
eslint.config.js               lint rules, incl. "no localStorage outside migration.ts"
.github/workflows/             checks.yml (all checks) ← ci.yml (every PR / push to main),
                                release.yml (version tags: checks, then zip the tested dist/ and publish it
                                with release-notes/vX.Y.Z.md as the notes)
```

## Build & verify

Package manager is pnpm (version pinned in `package.json`'s `packageManager`;
`pnpm-lock.yaml` is the lockfile — don't add a `package-lock.json`). Node 22+.

```
pnpm install --frozen-lockfile
pnpm exec playwright install chromium   # once, for the robot tests
pnpm build        # tsc type-check, then Vite → dist/
pnpm watch        # rebuild dist/ on every save
pnpm check        # lint, typecheck, logic tests, build, robot tests
pnpm visual       # approved-screenshot comparisons, in Docker (CI runs them too)
```

Individually: `pnpm lint`, `pnpm typecheck`, `pnpm test` (logic and
component tests, ~1 s), `pnpm test:e2e` (robot tests against the current `dist/` — build
first). To try it by hand: `chrome://extensions` → Developer mode →
**Load unpacked** → select `dist/` (not the repo root).

**Automated checks are the release gate.** `.github/workflows/checks.yml`
runs all of the above on every pull request and before every release; a
version tag whose checks fail never gets a release zip. New behavior needs
tests in the same change: logic in `tests/unit/`, user-visible journeys in
`tests/e2e/` (select elements by role and accessible name, the way a user
finds them — not by CSS class — so tests survive restyling). The
accessibility scan in `tests/e2e/accessibility.spec.ts` skips only the rules
in its `KNOWN_GAPS` list (empty since v3.0 — every screen passes every rule,
color contrast included, in light and dark); never
add to that list to get a run passing. `tests/e2e/focus-rings.spec.ts` Tabs through
every screen and fails when a focus ring is cut off, by a clipping box around it or the
window's edge (cut-off rings were found by hand in 4.2.1 and 4.2.2); a new screen gets a
walk of its own there.

**Approved screenshots.** `tests/visual/` compares every screen, in light and
dark, with its approved picture. Pixels only match on identical rendering, so
these run only in Playwright's Docker image — `pnpm visual` locally (Docker
must be running), the same image in CI's `visual` job; the config refuses to
run anywhere else. The image tag in `scripts/visual-docker.sh` and
`checks.yml` must match `@playwright/test`'s version. Change the approved
pictures only for an intended visual change: run `pnpm visual:update`, look
at every changed picture, and show before/after in the pull request. A
failing run's report has expected, actual and diff side by side. A picture
that is off by a pixel only now and then can be something other than motion:
Chromium sometimes repaints just the changed part of a tile, and edges that
part cuts through come out slightly different. Giving that one test
`test.use({ wholeTileRepaints: true })` (`tests/e2e/fixtures.ts`; the color
strip's and the keyboard-focus tests have it) makes it repeatable, without a
mask. That can also change the test's own picture by a few edge pixels (it did
for 8 other screens), and then it's a
re-approval like any other, with before/after shown. Never raise
`maxDiffPixels`.

What automation doesn't cover still needs a person: drag-and-drop feel,
animation smoothness, and the manual release pass at the top of
`TESTING.md`. Cases there are marked **[auto]** when a test implements them.

## Working conventions

- **No `localStorage`.** All persistent data goes through
  `chrome.storage.local` via `src/storage/chromeStorage.ts`. The one
  exception is `src/storage/migration.ts`, which reads legacy
  `localStorage` data on first run *in order to migrate it away* — never
  add new code that reads or writes `localStorage` for anything else.
  ESLint enforces this.
- **Changing what's stored goes through `src/storage/upgrade.ts`.** Bump
  `CURRENT_SCHEMA_VERSION` and add a pure `{ from, to, migrate }` step to
  `MIGRATIONS`, with tests (see `tests/unit/upgrade.test.ts`). Never
  reshape stored data anywhere else.
- **Manifest permissions are minimal on purpose** (`activeTab`, `storage`,
  `favicon`, `contextMenus`, `scripting`, `sidePanel`, `alarms`, plus the optional `tabs`,
  requested at the moment you first save a whole window, or first save from the
  side panel, which gets no `activeTab`, and the optional `notifications`, with the first reminder). There are no content scripts: the
  only code that runs in a page is `readLinkText`, once, when you pick a category
  in the right-click menu (that click is what grants `activeTab`). Never put a
  permission that shows a warning in the required list: an update adding one
  disables the extension until the user accepts it. If a new feature needs a new permission, that's a deliberate,
  visible change — don't add broader permissions "to be safe."
- **Every word on screen comes from the dictionaries.** Text the user can see or hear
  (labels, tooltips, toasts, accessible names, notifications, menus) goes in
  `src/ui/locales/en.ts` and in every other dictionary there, never as a literal in a
  component. Write a count as a whole sentence per plural form, never `"tab" + "s"`, and a
  sentence with a key cap or field in it as one string with `{}` (see `Slotted.tsx`), never
  as pieces glued around it. Names the user gave (categories, saved windows, titles, notes)
  are never translated; "Uncategorized" is stored in English and shown with `categoryLabel`.
- **Preact for screens, no state library.** Preact was adopted for the
  v3.0 redesign; don't add another UI or state library. Components keep
  their styles in a sibling `*.module.css` (scoped by the build, so two
  components can never clash over a class name) and take every color
  from `src/ui/tokens.css` variables — never a hard-coded color, so light
  and dark both stay complete. Components call the domain modules
  (`TabRepository`, `CategoryRepository`, …), never `chrome.storage`
  directly.
- **Small, single-responsibility modules.** Data model, storage,
  rendering, and DOM wiring stay in separate files (see the `src/`
  breakdown above) rather than one file doing everything.
- **Every interactive control gives immediate visible feedback** — a
  state change, animation, or message. Don't ship a click handler that
  does something invisible.
- **Build output (`dist/`) is never committed.** CI
  (`.github/workflows/release.yml`) builds and packages a distributable
  zip on every `vX.Y.Z` tag push (after all checks pass, and only if the
  tag matches `manifest.json`'s version and `release-notes/vX.Y.Z.md`
  exists — the release is published with those notes, so GitHub's release
  email carries them) — that's the artifact that gets
  distributed, not a locally-built copy, except when explicitly noted
  otherwise (e.g. `PUBLISHING.md` has a documented one-off exception for
  the first Store submission).
- **Git**: one branch per release. On it, commit each stage once the owner
  has approved it (with its tests, docs and notes in the same commit); push
  the branch and open the pull request only when asked. Never push to
  `main`: the owner merges. Tagging and pushing a release tag
  (`git tag -a vX.Y.Z`, `git push origin vX.Y.Z`) is fine to run directly
  once asked to do so.
- **Docs are part of the change, not a follow-up.** A change isn't done
  until every doc it affects agrees with the code: `README.md` (features,
  dev workflow), this file's `src/` breakdown, `TESTING.md` (new cases for
  new behavior, marked **[auto]** where a test covers them; existing cases
  whose expected UI text changed), the automated tests themselves,
  `PRIVACY.md` (any change to what's stored, computed, or requested over
  the network — its URL is the live Store-listing policy, so drift here
  is a compliance problem, not just a stale comment), `PUBLISHING.md`
  (its listing copy and permission justifications quote the current
  permission set and feature list — easy to forget since it's only
  touched at release time, not on every spec), and the manifest's
  `permissions` list. Check this before considering a spec finished, the
  same way a green `pnpm check` is — not as a separate pass at
  release time. This keeps a Store submission a packaging step rather
  than a scramble to reverse-engineer what actually shipped.

## Spec-driven development

This project was rebuilt using GitHub's spec-kit workflow
(constitution → specify → clarify → plan → tasks → implement). The
toolkit itself (`.specify/`, `.claude/skills/speckit-*`) lives locally and
is intentionally not committed to this repo, along with any per-feature
`specs/<feature>/` output — see `SPEC_KIT_GUIDE.md` (also local-only) for
the full playbook if you're running a new feature through it. The
short version if that file isn't present: constitution once, then per
feature run specify → clarify → plan → tasks → implement, implementing
and verifying one user story at a time rather than the whole feature at
once.

## Publishing

`PUBLISHING.md` (committed) has the full Chrome Web Store submission
playbook — listing copy, permission justifications, data-usage
disclosures, and the update flow for subsequent versions. Its listing
copy quotes the current permission set and feature list directly, so it
drifts the same way `PRIVACY.md` does: a spec that changes either needs
to update this file too, not just at release time. `PRIVACY.md`
(committed — its URL is the declared privacy policy in the Store listing,
so it must stay live on `main`) is the actual privacy policy shown to
users and reviewers.
