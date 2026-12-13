import type { Locator, Page } from "@playwright/test";
import { test, expect, LIBRARY_URL, SIDE_PANEL_URL, WELCOME_URL, waitUntilReady } from "../e2e/fixtures";
import { answerPermissionPrompt, openSettings, openSiteTab, seedLibrary, tabList } from "../e2e/helpers";

/**
 * One approved picture per screen and state, in light and dark (see playwright.visual.config.ts).
 * Fixed data, a fixed 380×600 window and the pointer parked off the rows keep every run identical.
 */
const LIBRARY = [
    { title: "Pull requests · eamoe/TabSandwich", url: "https://github.com/eamoe/TabSandwich/pulls", category: "Work" },
    { title: "Q3 Roadmap", url: "https://docs.google.com/document/d/q3", category: "Work", daysAgo: 2 },
    { title: "Manifest file format | Chrome Extensions", url: "https://developer.chrome.com/docs/extensions/manifest", category: "Work", daysAgo: 12 },
    { title: "Principles of calm technology", url: "https://calmtech.com/principles", category: "Reading", daysAgo: 9 },
    { title: "Local-first software", url: "https://inkandswitch.com/local-first", category: "Reading", daysAgo: 4 },
    { title: "Lisbon in 3 days: an itinerary", url: "https://lonelyplanet.com/lisbon", category: "Travel", daysAgo: 15 },
    { title: "Pastéis de nata at home", url: "https://bbcgoodfood.com/nata", category: "Recipes", daysAgo: 2 },
    { title: "Standing desk comparison", url: "https://rtings.com/desk", daysAgo: 1 },
    { title: "Hacker News", url: "https://news.ycombinator.com/" },
];
/** A saved window (with a fixed name: a new one gets a random name) among a few loose tabs. */
const WINDOW_LIBRARY = [
    { title: "Pull requests · eamoe/TabSandwich", url: "https://github.com/eamoe/TabSandwich/pulls", category: "Work", groupId: "w" },
    { title: "Vite 8 release notes", url: "https://vite.dev/blog/announcing-vite8", category: "Work", groupId: "w" },
    { title: "Preact Guide: Hooks", url: "https://preactjs.com/guide/v10/hooks", category: "Work", groupId: "w" },
    { title: "chrome.permissions – Chrome for Developers", url: "https://developer.chrome.com/docs/extensions/reference/api/permissions", groupId: "w" },
    { title: "Array.prototype.toSorted() – MDN", url: "https://developer.mozilla.org/docs/toSorted", groupId: "w" },
    ...LIBRARY.slice(1, 5),
];
const WINDOW = { id: "w", name: "Toasted Rye" };
const TODAY = new Date("2026-10-06T12:00:00Z");
/** Presses Tab from the top of the page until the control has focus, the way a keyboard user reaches it. */
async function tabTo(page: Page, control: Locator): Promise<void> {
    await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
    for (let i = 0; i < 40 && !(await control.evaluate((el) => el === document.activeElement)); i++) await page.keyboard.press("Tab");
    await expect(control).toBeFocused();
}
const SETTINGS = {
    categories: ["Work", "Reading", "Travel", "Recipes"],
    categoryColors: { Work: "blue", Reading: "purple", Travel: "teal", Recipes: "coral" },
};

for (const colorScheme of ["light", "dark"] as const) {
    test.describe(`Screens (${colorScheme})`, () => {
        test.beforeEach(async ({ context, popup }) => {
            // A fixed "today", so dates shown (a saved window's) never change the picture.
            await popup.clock.setFixedTime(TODAY);
            await popup.setViewportSize({ width: 380, height: 600 });
            await popup.emulateMedia({ colorScheme, reducedMotion: "reduce" });
            await seedLibrary(popup, LIBRARY, SETTINGS);
            await openSiteTab(context, popup, "Designing calm interfaces");
            await popup.mouse.move(0, 599);
        });

        test("main list", async ({ popup }) => {
            await expect(popup).toHaveScreenshot(`main-${colorScheme}.png`);
        });

        test("two pinned tabs on top, one of them hovered", async ({ popup }) => {
            const library = LIBRARY.map((t) => (t.title === "Hacker News" || t.title === "Principles of calm technology" ? { ...t, pinned: true } : t));
            await seedLibrary(popup, library, SETTINGS);
            await popup.mouse.move(0, 599);
            await tabList(popup).getByRole("listitem").filter({ hasText: "Hacker News" }).hover();
            await expect(popup).toHaveScreenshot(`pinned-${colorScheme}.png`);
        });

        test("the archive, a row hovered", async ({ popup }) => {
            const library = LIBRARY.map((t, i) => (i % 3 === 1 ? { ...t, archivedDaysAgo: i } : t));
            await seedLibrary(popup, library, SETTINGS);
            await popup.getByRole("button", { name: /^Archived/ }).click();
            await popup.mouse.move(0, 599);
            await tabList(popup).getByRole("listitem").first().hover();
            await expect(popup).toHaveScreenshot(`archive-${colorScheme}.png`);
        });

        test("rows with notes, and the save card's note open", async ({ popup }) => {
            const notes: Record<string, string> = {
                "Q3 Roadmap": "numbers for Thursday's board meeting",
                "Principles of calm technology": "quoted in the onboarding redesign doc, section 3 — worth a second read before it goes out",
            };
            await seedLibrary(popup, LIBRARY.map((t) => (notes[t.title] ? { ...t, note: notes[t.title] } : t)), SETTINGS);
            await popup.getByRole("button", { name: "Add a note" }).click();
            await popup.getByRole("textbox", { name: "Note" }).fill("for the calm-tech reading list");
            await popup.mouse.move(0, 599);
            await expect(popup).toHaveScreenshot(`notes-${colorScheme}.png`);
        });

        test("the cleanup tip", async ({ popup }) => {
            const old = LIBRARY.map((t) => (t.category === "Work" || t.category === "Travel" ? { ...t, daysAgo: 300 } : t));
            await seedLibrary(popup, old, SETTINGS, { trackingSinceDaysAgo: 365 });
            await popup.mouse.move(0, 599);
            await expect(popup).toHaveScreenshot(`cleanup-tip-${colorScheme}.png`);
        });

        test("a suggested category on the save card", async ({ popup }) => {
            await seedLibrary(popup, [...LIBRARY, { title: "Older", url: "https://example.test/Older", category: "Reading" }], SETTINGS);
            await popup.mouse.move(0, 599);
            await expect(popup).toHaveScreenshot(`suggested-${colorScheme}.png`);
        });

        test("editing a row", async ({ popup }) => {
            await popup.getByRole("button", { name: "Edit Q3 Roadmap" }).click();
            await expect(popup).toHaveScreenshot(`edit-${colorScheme}.png`);
        });

        test("reminders on rows", async ({ popup }) => {
            await seedLibrary(popup, [{ ...LIBRARY[0], remindInDays: 1 }, { ...LIBRARY[1], remindInDays: -1 }, { ...LIBRARY[2], remindInDays: 12, pinned: true }], SETTINGS);
            await popup.mouse.move(0, 599);
            await expect(popup).toHaveScreenshot(`reminders-${colorScheme}.png`);
        });

        test("adding a link by hand", async ({ popup }) => {
            await popup.getByRole("button", { name: "Add link manually" }).click();
            await expect(popup).toHaveScreenshot(`manual-${colorScheme}.png`);
        });

        test("a category filter", async ({ popup }) => {
            await popup.getByRole("button", { name: "Reading", exact: true }).click();
            await popup.mouse.move(0, 599);
            await expect(popup).toHaveScreenshot(`filter-${colorScheme}.png`);
        });

        test("the sort menu open", async ({ popup }) => {
            await popup.getByRole("button", { name: /^Sort:/ }).click();
            await expect(popup.getByRole("menu")).toBeVisible();
            await expect(popup).toHaveScreenshot(`sort-menu-${colorScheme}.png`);
        });

        test("sorted newest first", async ({ popup }) => {
            await popup.getByRole("button", { name: /^Sort:/ }).click();
            await popup.getByRole("menuitemradio", { name: "Newest first" }).click();
            await expect(popup.getByRole("button", { name: "Sort: Newest first" })).toBeVisible();
            await popup.mouse.move(0, 599);
            await expect(popup).toHaveScreenshot(`sorted-${colorScheme}.png`);
        });

        test("a search with no results inside a filter", async ({ popup }) => {
            await popup.getByRole("button", { name: "Work", exact: true }).click();
            await popup.getByRole("textbox", { name: "Search saved tabs" }).fill("sourdough");
            await popup.mouse.move(0, 599);
            await expect(popup).toHaveScreenshot(`no-matches-${colorScheme}.png`);
        });

        test("what's new after an update", async ({ popup }) => {
            await seedLibrary(popup, LIBRARY, SETTINGS, { seenVersion: "3.0.0" });
            await popup.mouse.move(0, 599);
            await expect(popup.getByRole("region", { name: /^New in / })).toBeVisible();
            // The note's wording changes every release; that's not a visual change.
            await expect(popup).toHaveScreenshot(`whats-new-${colorScheme}.png`, { mask: [popup.getByRole("region", { name: /^New in / }).getByRole("list")] });
        });

        test("the save card on a page that's already saved", async ({ context, popup }) => {
            const url = await openSiteTab(context, popup, "Designing calm interfaces");
            await seedLibrary(popup, [...LIBRARY, { title: "Designing calm interfaces", url, category: "Reading", daysAgo: 12 }], SETTINGS);
            await popup.mouse.move(0, 599);
            await expect(popup.getByRole("button", { name: "Update" })).toBeVisible();
            await expect(popup).toHaveScreenshot(`already-saved-${colorScheme}.png`);
        });

        test.describe(() => {
            // Leaving the search box restyles it, and the focus ring moves onto a row, so Chromium
            // repaints parts of the screen. Repainted alone (its default, picked at random), the
            // edges those parts cut through (the search box's, the save card's site icon) came out
            // a pixel different in about 1 run in 8. Whole-tile repaints give the approved picture
            // every time (see `wholeTileRepaints` in tests/e2e/fixtures.ts).
            test.use({ wholeTileRepaints: true });

            test("a row reached with the keyboard", async ({ popup }) => {
                // Into the list from the search box, the way a keyboard user gets there. The first
                // row sits just below the list's scrolling edge, which once cut off its ring's top.
                await popup.getByRole("textbox", { name: "Search saved tabs" }).press("ArrowDown");
                await expect(popup.getByRole("button", { name: LIBRARY[0].title, exact: true })).toBeFocused();
                await expect(popup).toHaveScreenshot(`keyboard-focus-${colorScheme}.png`);
            });

            test("a saved window reached with the keyboard", async ({ popup }) => {
                // The ring goes round the whole head, its ⋯ included, as a tab's goes round its row.
                await seedLibrary(popup, WINDOW_LIBRARY, SETTINGS, { groups: [WINDOW] });
                // Into the list from the search box: the window is its first row.
                await popup.getByRole("textbox", { name: "Search saved tabs" }).press("ArrowDown");
                await expect(popup.locator(`button[data-group-name="${WINDOW.name}"]`)).toBeFocused();
                await popup.mouse.move(0, 599);
                await expect(popup).toHaveScreenshot(`keyboard-focus-window-${colorScheme}.png`);
            });

            test("the save card's Restore reached with the keyboard", async ({ context, popup }) => {
                // The ring sits inside the link, clear of the title above; the line once cut it to two sides.
                const url = await openSiteTab(context, popup, "Designing calm interfaces");
                await seedLibrary(popup, [...LIBRARY, { title: "Designing calm interfaces", url, category: "Reading", archivedDaysAgo: 1 }], SETTINGS);
                await tabTo(popup, popup.getByRole("region", { name: "Current tab" }).getByRole("button", { name: "Restore" }));
                await popup.mouse.move(0, 599);
                await expect(popup).toHaveScreenshot(`keyboard-focus-restore-${colorScheme}.png`);
            });

            test("the selection bar's Move to… reached with the keyboard", async ({ popup }) => {
                // The bar is the filter row's height exactly; it once cut its controls' rings at the top and bottom.
                await popup.getByRole("button", { name: "Select tabs" }).click();
                await popup.getByRole("checkbox", { name: "Q3 Roadmap" }).click();
                await tabTo(popup, popup.getByRole("navigation", { name: "Selected tabs" }).getByRole("combobox"));
                await popup.mouse.move(0, 599);
                await expect(popup).toHaveScreenshot(`keyboard-focus-selecting-${colorScheme}.png`);
            });

            test("the last filter pill reached with Tab", async ({ popup }) => {
                // Scrolled fully into view, ring and all: Chrome alone left it half under the sort button.
                await tabTo(popup, popup.getByRole("button", { name: "Uncategorized", exact: true }));
                await popup.mouse.move(0, 599);
                await expect(popup).toHaveScreenshot(`keyboard-focus-pill-${colorScheme}.png`);
            });

            test("settings: a tab and a choice reached with the keyboard", async ({ popup }) => {
                // The tab's ring goes round its name, above the underline; a choice's sits inside it,
                // off its neighbours. They once framed the whole tab, and ran over the next choice.
                await openSettings(popup);
                await tabTo(popup, popup.getByRole("tab", { name: "General" }));
                await popup.mouse.move(0, 599);
                await expect(popup).toHaveScreenshot(`settings-tab-focus-${colorScheme}.png`);
                await tabTo(popup, popup.getByRole("button", { name: "Dark" }));
                await expect(popup).toHaveScreenshot(`settings-choice-focus-${colorScheme}.png`);
            });
        });

        test("the save card, with the window's pages in the archive", async ({ context, popup }) => {
            // Saving once gives the line Chrome's OK to see every tab; reopened, it knows they're archived.
            await answerPermissionPrompt(context, popup, "grant");
            const lisbon = await openSiteTab(context, popup, "Lisbon in 3 days");
            const url = await openSiteTab(context, popup, "Designing calm interfaces");
            const archived = [
                { title: "Lisbon in 3 days", url: lisbon, category: "Travel", groupId: "a", archivedDaysAgo: 1 },
                { title: "Designing calm interfaces", url, category: "Reading", groupId: "a", archivedDaysAgo: 1 },
            ];
            await seedLibrary(popup, [...LIBRARY.slice(0, 5), ...archived], SETTINGS, { groups: [{ id: "a", name: "Warm Roll" }] });
            await popup.getByRole("button", { name: /^Save all \d+ tabs in this window$/ }).click();
            await expect(popup.getByRole("button", { name: "Restore" }).last()).toBeVisible();
            await popup.reload();
            await waitUntilReady(popup);
            await expect(popup.getByText("2 open tabs are in your archive")).toBeVisible();
            await popup.mouse.move(0, 599);
            await expect(popup).toHaveScreenshot(`window-in-archive-${colorScheme}.png`);
        });

        test("a saved window, closed", async ({ popup }) => {
            await seedLibrary(popup, WINDOW_LIBRARY, SETTINGS, { groups: [WINDOW] });
            await popup.mouse.move(0, 599);
            await expect(popup).toHaveScreenshot(`window-closed-${colorScheme}.png`);
        });

        test("a saved window, open, with its menu", async ({ popup }) => {
            await seedLibrary(popup, WINDOW_LIBRARY, SETTINGS, { groups: [{ ...WINDOW, collapsed: false }] });
            await popup.getByRole("button", { name: `Actions for ${WINDOW.name}` }).click();
            await expect(popup.getByRole("menu")).toBeVisible();
            await expect(popup).toHaveScreenshot(`window-menu-${colorScheme}.png`);
        });

        test("choosing several tabs", async ({ popup }) => {
            await seedLibrary(popup, WINDOW_LIBRARY, SETTINGS, { groups: [{ ...WINDOW, collapsed: false }] });
            await popup.getByRole("button", { name: "Select tabs" }).click();
            await popup.getByRole("checkbox", { name: "Vite 8 release notes" }).click();
            await popup.getByRole("checkbox", { name: "Q3 Roadmap" }).click();
            await popup.mouse.move(0, 599);
            await expect(popup.getByRole("navigation", { name: "Selected tabs" })).toContainText("2 selected");
            await expect(popup).toHaveScreenshot(`selecting-${colorScheme}.png`);
        });

        test("settings: general", async ({ popup }) => {
            await openSettings(popup);
            await expect(popup).toHaveScreenshot(`settings-general-${colorScheme}.png`);
        });

        test("the header's Open in menu", async ({ popup }) => {
            await popup.getByRole("button", { name: "Open in" }).click();
            await popup.mouse.move(0, 599);
            await expect(popup).toHaveScreenshot(`open-in-${colorScheme}.png`);
        });

        test.describe(() => {
            // The strip's shadow reaches into the Work row, so opening it repaints the bottom of
            // Work's dot and moon. Repainted alone (Chromium's default, picked at random) those
            // edges came out a pixel different in about 1 run in 30. Whole-tile repaints give the
            // approved picture every time (see `wholeTileRepaints` in tests/e2e/fixtures.ts).
            test.use({ wholeTileRepaints: true });

            test("settings: categories with the color strip open", async ({ popup }) => {
                await openSettings(popup, "Categories");
                await popup.getByRole("button", { name: "Color for Reading" }).click();
                await expect(popup).toHaveScreenshot(`settings-categories-${colorScheme}.png`);
            });
        });

        test("settings: import choice", async ({ popup }) => {
            await openSettings(popup, "Backup");
            await popup.locator("#import-file-input").setInputFiles({
                name: "backup.json",
                mimeType: "application/json",
                buffer: Buffer.from(JSON.stringify({ tabs: [{ title: "A", url: "https://a.example.com" }] })),
            });
            await expect(popup.getByRole("button", { name: "Merge" })).toBeVisible();
            await expect(popup).toHaveScreenshot(`settings-backup-${colorScheme}.png`);
        });

        test("settings: about", async ({ popup }) => {
            await openSettings(popup, "About");
            // The version changes every release; that's not a visual change.
            await expect(popup).toHaveScreenshot(`settings-about-${colorScheme}.png`, { mask: [popup.getByText(/^Version /)] });
        });
    });
}

for (const colorScheme of ["light", "dark"] as const) {
    test(`first run: nothing saved yet (${colorScheme})`, async ({ popup }) => {
        await popup.setViewportSize({ width: 380, height: 600 });
        await popup.emulateMedia({ colorScheme, reducedMotion: "reduce" });
        await seedLibrary(popup, []);
        await expect(popup.getByRole("heading", { name: "Nothing saved yet" })).toBeVisible();
        await expect(popup).toHaveScreenshot(`empty-${colorScheme}.png`);
    });

    test(`the library (${colorScheme})`, async ({ popup }) => {
        await popup.clock.setFixedTime(TODAY);
        await popup.emulateMedia({ colorScheme, reducedMotion: "reduce" });
        await seedLibrary(popup, WINDOW_LIBRARY.map((t, i) => (i === 5 ? { ...t, note: "numbers for Thursday's board meeting", pinned: true } : t)), SETTINGS, { groups: [WINDOW] });
        await popup.setViewportSize({ width: 1280, height: 800 });
        await popup.goto(LIBRARY_URL);
        await waitUntilReady(popup);
        await popup.mouse.move(640, 5);
        await expect(popup).toHaveScreenshot(`library-${colorScheme}.png`);
    });

    test(`the library, a column header reached with the keyboard (${colorScheme})`, async ({ popup }) => {
        await popup.clock.setFixedTime(TODAY);
        await popup.emulateMedia({ colorScheme, reducedMotion: "reduce" });
        await seedLibrary(popup, WINDOW_LIBRARY, SETTINGS, { groups: [WINDOW] });
        await popup.setViewportSize({ width: 1280, height: 800 });
        await popup.goto(LIBRARY_URL);
        await waitUntilReady(popup);
        // Tab from the header before it: the button fills its sticky header cell, whose
        // neighbor and the table's top edge once cut its ring down to two sides.
        await popup.getByRole("columnheader", { name: "Title" }).getByRole("button").focus();
        await popup.keyboard.press("Tab");
        await expect(popup.getByRole("columnheader", { name: "Category" }).getByRole("button")).toBeFocused();
        await popup.mouse.move(640, 5);
        await expect(popup).toHaveScreenshot(`library-header-focus-${colorScheme}.png`);
    });

    test(`the library, with tabs picked and a row hovered (${colorScheme})`, async ({ popup }) => {
        await popup.clock.setFixedTime(TODAY);
        await popup.emulateMedia({ colorScheme, reducedMotion: "reduce" });
        await seedLibrary(popup, WINDOW_LIBRARY, SETTINGS, { groups: [WINDOW] });
        await popup.setViewportSize({ width: 1280, height: 800 });
        await popup.goto(LIBRARY_URL);
        await waitUntilReady(popup);
        await popup.getByRole("checkbox", { name: "Select Q3 Roadmap" }).click();
        await popup.getByRole("checkbox", { name: "Select Local-first software" }).click();
        await popup.getByRole("row").filter({ hasText: "Vite 8 release notes" }).hover();
        await expect(popup).toHaveScreenshot(`library-picked-${colorScheme}.png`);
    });

    test(`the library's Undo toast (${colorScheme})`, async ({ popup }) => {
        await popup.clock.setFixedTime(TODAY);
        await popup.emulateMedia({ colorScheme, reducedMotion: "reduce" });
        await seedLibrary(popup, WINDOW_LIBRARY, SETTINGS, { groups: [WINDOW] });
        await popup.setViewportSize({ width: 1280, height: 800 });
        await popup.goto(LIBRARY_URL);
        await waitUntilReady(popup);
        await popup.getByRole("row").filter({ hasText: "Q3 Roadmap" }).hover();
        await popup.getByRole("button", { name: "Archive Q3 Roadmap" }).click();
        await expect(popup.getByRole("button", { name: "Undo" })).toBeVisible();
        await popup.mouse.move(640, 5);
        await expect(popup).toHaveScreenshot(`library-toast-${colorScheme}.png`);
    });

    test(`the library's Settings (${colorScheme})`, async ({ popup }) => {
        await popup.clock.setFixedTime(TODAY);
        await popup.emulateMedia({ colorScheme, reducedMotion: "reduce" });
        await seedLibrary(popup, WINDOW_LIBRARY, SETTINGS, { groups: [WINDOW] });
        await popup.setViewportSize({ width: 1280, height: 800 });
        await popup.goto(LIBRARY_URL);
        await waitUntilReady(popup);
        await popup.getByRole("button", { name: "Open settings" }).click();
        await expect(popup.getByRole("main", { name: "Settings" })).toBeVisible();
        await popup.mouse.move(640, 5);
        await expect(popup).toHaveScreenshot(`library-settings-${colorScheme}.png`);
    });

    test(`the library's add dialog (${colorScheme})`, async ({ popup }) => {
        await popup.clock.setFixedTime(TODAY);
        await popup.emulateMedia({ colorScheme, reducedMotion: "reduce" });
        await seedLibrary(popup, WINDOW_LIBRARY, SETTINGS, { groups: [WINDOW] });
        await popup.setViewportSize({ width: 1280, height: 800 });
        await popup.goto(LIBRARY_URL);
        await waitUntilReady(popup);
        await popup.getByRole("button", { name: "Add link manually" }).click();
        await popup.mouse.move(640, 5);
        await expect(popup).toHaveScreenshot(`library-add-${colorScheme}.png`);
    });

    test(`the side panel (${colorScheme})`, async ({ context, popup }) => {
        await popup.clock.setFixedTime(TODAY);
        await popup.emulateMedia({ colorScheme, reducedMotion: "reduce" });
        await seedLibrary(popup, LIBRARY, SETTINGS);
        await popup.setViewportSize({ width: 360, height: 800 });
        await popup.goto(SIDE_PANEL_URL);
        await waitUntilReady(popup);
        await openSiteTab(context, popup, "Designing calm interfaces");
        await popup.mouse.move(0, 799);
        await expect(popup).toHaveScreenshot(`side-panel-${colorScheme}.png`);
    });

    test(`the side panel, before it may see the page (${colorScheme})`, async ({ context, popup }) => {
        await popup.clock.setFixedTime(TODAY);
        await popup.emulateMedia({ colorScheme, reducedMotion: "reduce" });
        await seedLibrary(popup, LIBRARY, SETTINGS);
        await popup.setViewportSize({ width: 360, height: 800 });
        await popup.goto(SIDE_PANEL_URL);
        await waitUntilReady(popup);
        const url = "https://unseen.example.org/article";
        await context.route(url, (route) => route.fulfill({ contentType: "text/html", body: "<!doctype html><title>Unseen</title>" }));
        const opened = context.waitForEvent("page");
        await popup.evaluate((u) => chrome.tabs.create({ url: u, active: true }), url);
        await (await opened).waitForLoadState();
        await expect(popup.getByRole("region", { name: "Current tab" })).toContainText("The page you're on");
        await popup.mouse.move(0, 799);
        await expect(popup).toHaveScreenshot(`side-panel-unseen-${colorScheme}.png`);
    });

    test(`the welcome page (${colorScheme})`, async ({ popup }) => {
        await popup.setViewportSize({ width: 1000, height: 640 });
        await popup.emulateMedia({ colorScheme, reducedMotion: "reduce" });
        await popup.goto(WELCOME_URL);
        await expect(popup.getByRole("main")).toContainText("Press");
        await expect(popup).toHaveScreenshot(`welcome-${colorScheme}.png`);
    });
}
