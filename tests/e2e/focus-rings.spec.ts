import type { Page } from "@playwright/test";
import { test, expect, LIBRARY_URL, SIDE_PANEL_URL, WELCOME_URL, waitUntilReady } from "./fixtures";
import { openSettings, openSiteTab, seedLibrary } from "./helpers";

/**
 * TC-340: every screen walked with Tab, the way a keyboard user goes through it; at each stop, the
 * focus ring must show whole. A ring is drawn outside its control or inside it; one that a
 * clipping box around it (a line that cuts long text short, a scrolling list, a bar of fixed
 * height) or the window's edge cuts into fails here, with where and by how much. Kinds of cut-off
 * rings found by hand before this test existed: a column header's (4.2.1), the first row's (4.2.1),
 * the save card's Restore, the selection bar's, a filter pill half under the sort button (4.2.2).
 * How each ring looks is for the approved screenshots (tests/visual); this checks only that none is cut.
 */

const LIBRARY = [
    { title: "Pull requests · eamoe/TabSandwich", url: "https://github.com/eamoe/TabSandwich/pulls", category: "Work" },
    { title: "Q3 Roadmap", url: "https://docs.google.com/document/d/q3", category: "Work", daysAgo: 2 },
    { title: "Principles of calm technology", url: "https://calmtech.com/principles", category: "Reading", daysAgo: 9 },
    { title: "Lisbon in 3 days: an itinerary", url: "https://lonelyplanet.com/lisbon", category: "Travel", daysAgo: 15 },
    { title: "Hacker News", url: "https://news.ycombinator.com/" },
];
const WINDOW_LIBRARY = [
    { title: "Vite 8 release notes", url: "https://vite.dev/blog/announcing-vite8", category: "Work", groupId: "w" },
    { title: "Preact Guide: Hooks", url: "https://preactjs.com/guide/v10/hooks", category: "Work", groupId: "w" },
    ...LIBRARY,
];
const SETTINGS = { categories: ["Work", "Reading", "Travel"], categoryColors: { Work: "blue", Reading: "purple", Travel: "teal" } };
const WINDOW = { id: "w", name: "Toasted Rye" };

/** The focused control: its name, and what's wrong with its ring (nothing, if it's whole). */
function inspectFocus(): { name: string; problems: string[] } | null {
    const el = document.activeElement as HTMLElement | null;
    if (!el || el === document.body) return null;
    const name = `${el.tagName.toLowerCase()} "${(el.getAttribute("aria-label") || el.textContent || el.id || "").trim().replace(/\s+/g, " ").slice(0, 40)}"`;
    // The search boxes show focus their own way: the whole box turns from tinted to plain.
    if (el.id === "search-input" || el.id === "library-search") return { name, problems: [] };
    const px = (v: string) => parseFloat(v) || 0;
    const outlineReach = (cs: CSSStyleDeclaration) => (cs.outlineStyle !== "none" && px(cs.outlineWidth) > 0 ? px(cs.outlineOffset) + px(cs.outlineWidth) : null);
    // Where the ring is drawn: the control's own outline, its ::after's (a tab's row), a part of it
    // (a Settings tab's name), or the box around it (a saved window's head).
    let host: Element = el;
    let reach = outlineReach(getComputedStyle(el));
    if (reach === null) {
        const after = getComputedStyle(el, "::after");
        if (after.content !== "none") reach = outlineReach(after);
    }
    for (const child of reach === null ? Array.from(el.children) : []) {
        const r = outlineReach(getComputedStyle(child));
        if (r !== null) { host = child; reach = r; break; }
    }
    for (let a = el.parentElement, i = 0; reach === null && a && i < 4; a = a.parentElement, i++) {
        const r = outlineReach(getComputedStyle(a));
        if (r !== null) { host = a; reach = r; }
    }
    if (reach === null) return { name, problems: ["shows no focus ring"] };
    const r = host.getBoundingClientRect();
    const ring = { left: r.left - reach, top: r.top - reach, right: r.right + reach, bottom: r.bottom + reach };
    const problems: string[] = [];
    const E = 0.5;
    // Only the boxes around it can cut a ring off, never the control's own overflow.
    for (let a = host.parentElement; a; a = a.parentElement) {
        const cs = getComputedStyle(a);
        const clipsX = cs.overflowX !== "visible", clipsY = cs.overflowY !== "visible";
        if (!clipsX && !clipsY) continue;
        const margin = cs.overflowX === "clip" || cs.overflowY === "clip" ? px((cs as unknown as { overflowClipMargin: string }).overflowClipMargin) : 0;
        const ar = a.getBoundingClientRect();
        const left = ar.left + a.clientLeft - margin, top = ar.top + a.clientTop - margin;
        const right = ar.left + a.clientLeft + a.clientWidth + margin, bottom = ar.top + a.clientTop + a.clientHeight + margin;
        const cut = [
            clipsX && ring.left < left - E ? `left ${(left - ring.left).toFixed(1)}px` : "",
            clipsX && ring.right > right + E ? `right ${(ring.right - right).toFixed(1)}px` : "",
            clipsY && ring.top < top - E ? `top ${(top - ring.top).toFixed(1)}px` : "",
            clipsY && ring.bottom > bottom + E ? `bottom ${(ring.bottom - bottom).toFixed(1)}px` : "",
        ].filter(Boolean);
        if (cut.length) problems.push(`ring cut off by <${a.tagName.toLowerCase()} class="${a.className}">: ${cut.join(", ")}`);
    }
    if (ring.left < -E || ring.top < -E || ring.right > innerWidth + E || ring.bottom > innerHeight + E) problems.push("ring cut off by the window's edge");
    return { name, problems };
}

/** Tabs through the page from its start until focus comes round again; returns every stop's problems. */
async function walk(page: Page, maxStops = 70): Promise<{ stops: number; problems: string[] }> {
    await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
    const seen = new Set<string>();
    const problems: string[] = [];
    for (let i = 0; i < maxStops; i++) {
        await page.keyboard.press("Tab");
        const stop = await page.evaluate(inspectFocus);
        if (!stop) continue;
        const where = await page.evaluate(() => { const r = document.activeElement!.getBoundingClientRect(); return `${Math.round(r.x)},${Math.round(r.y)}`; });
        if (seen.has(`${stop.name}@${where}`)) break;
        seen.add(`${stop.name}@${where}`);
        problems.push(...stop.problems.map((p) => `${stop.name}: ${p}`));
    }
    return { stops: seen.size, problems };
}

async function expectEveryRingWhole(page: Page, minStops: number): Promise<void> {
    const { stops, problems } = await walk(page);
    expect(problems).toEqual([]);
    expect(stops, "the walk reached the screen's controls").toBeGreaterThanOrEqual(minStops);
}

test.describe("Every focus ring shows whole (TC-340)", () => {
    test.beforeEach(async ({ popup }) => {
        await popup.setViewportSize({ width: 380, height: 600 });
        await popup.emulateMedia({ reducedMotion: "reduce" });
    });

    test("the popup, on a page in the archive", async ({ context, popup }) => {
        const url = await openSiteTab(context, popup, "Designing calm interfaces");
        await seedLibrary(popup, [...LIBRARY, { title: "Designing calm interfaces", url, category: "Reading", archivedDaysAgo: 1 }], SETTINGS);
        await expect(popup.getByRole("region", { name: "Current tab" }).getByRole("button", { name: "Restore" })).toBeVisible();
        await expectEveryRingWhole(popup, 15);
    });

    test("the popup, on a saved page, with an open saved window", async ({ context, popup }) => {
        const url = await openSiteTab(context, popup, "Designing calm interfaces");
        await seedLibrary(popup, [...WINDOW_LIBRARY, { title: "Designing calm interfaces", url, category: "Reading", daysAgo: 3 }], SETTINGS, { groups: [{ ...WINDOW, collapsed: false }] });
        await expect(popup.getByRole("button", { name: "Show", exact: true })).toBeVisible();
        await expectEveryRingWhole(popup, 15);
    });

    test("the popup, choosing several tabs", async ({ popup }) => {
        await seedLibrary(popup, WINDOW_LIBRARY, SETTINGS, { groups: [{ ...WINDOW, collapsed: false }] });
        await popup.getByRole("button", { name: "Select tabs" }).click();
        await popup.getByRole("checkbox", { name: "Q3 Roadmap" }).click();
        await expectEveryRingWhole(popup, 6);
    });

    test("the popup, adding a link by hand", async ({ popup }) => {
        await seedLibrary(popup, LIBRARY, SETTINGS);
        await popup.getByRole("button", { name: "Add link manually" }).click();
        await expectEveryRingWhole(popup, 10);
    });

    test("the popup, before anything is saved", async ({ popup }) => {
        await seedLibrary(popup, []);
        await expectEveryRingWhole(popup, 4);
    });

    for (const tab of ["General", "Categories", "Backup", "About"] as const) {
        test(`Settings: ${tab}`, async ({ popup }) => {
            await seedLibrary(popup, LIBRARY, SETTINGS);
            await openSettings(popup, tab);
            await expectEveryRingWhole(popup, 3);
        });
    }

    test("the side panel", async ({ popup }) => {
        await seedLibrary(popup, LIBRARY, SETTINGS);
        await popup.goto(SIDE_PANEL_URL);
        await waitUntilReady(popup);
        await expectEveryRingWhole(popup, 10);
    });

    test("the welcome page", async ({ popup }) => {
        await popup.setViewportSize({ width: 1280, height: 800 });
        await popup.goto(WELCOME_URL);
        await expect(popup.getByRole("button", { name: "Got it" })).toBeVisible();
        await expectEveryRingWhole(popup, 1);
    });

    for (const [where, hash] of [["the library", ""], ["the library's Settings", "#settings"], ["the library, adding a link", "#add"]] as const) {
        test(where, async ({ popup }) => {
            await seedLibrary(popup, WINDOW_LIBRARY, SETTINGS, { groups: [WINDOW] });
            await popup.setViewportSize({ width: 1280, height: 800 });
            await popup.goto(LIBRARY_URL + hash);
            await waitUntilReady(popup);
            await expectEveryRingWhole(popup, 15);
        });
    }
});
