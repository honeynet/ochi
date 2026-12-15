import { test, expect } from '@playwright/test';
import type { Page } from '@playwright/test';

const MOCK_EVENTS = [
    {
        id: 1,
        sensorID: 'sensor-1',
        srcHost: '203.0.113.7',
        srcPort: 51234,
        dstPort: 22,
        handler: 'ssh',
        timestamp: '2026-11-20T10:00:00Z',
    },
    {
        id: 2,
        sensorID: 'sensor-1',
        srcHost: '2001:0db8:85a3:0000:0000:8a2e:0370:7334',
        srcPort: 40000,
        dstPort: 80,
        handler: 'http',
        timestamp: '2026-11-20T10:01:00Z',
    },
];

const CELL_SELECTORS = [
    '.cell.check',
    '.cell.time',
    '.cell.sensor',
    '.cell.source',
    '.cell.dest',
    '.cell.handler',
    '.cell.scanner',
    '.cell.end',
    '.cell.frames',
    '.cell.details',
];

// The page holds two #message-log elements (the live list is hidden); use the visible one.
async function cellLefts(page: Page, target: 'header' | number): Promise<number[]> {
    return page.evaluate(
        ({ target, selectors }) => {
            const log = [...document.querySelectorAll('#message-log')].find(
                (l) => l.getBoundingClientRect().width > 0,
            )!;
            const base = log.getBoundingClientRect().left;
            const elements =
                target === 'header'
                    ? Array.from(log.querySelectorAll('.event-head > span'))
                    : selectors.map((sel) =>
                          log.querySelectorAll('.message')[target]?.querySelector(sel),
                      );
            return elements.map((el) =>
                el ? Math.round(el.getBoundingClientRect().left - base) : -1,
            );
        },
        { target, selectors: CELL_SELECTORS },
    );
}

let errors: string[] = [];

test.beforeEach(async ({ page }) => {
    await page.route('**/api/**', (route) => {
        const { pathname } = new URL(route.request().url());
        if (pathname === '/api/queries') {
            return route.fulfill({ json: [] });
        }
        return route.fulfill({ status: 401 });
    });
    await page.route('**/api/events**', (route) => {
        const { pathname } = new URL(route.request().url());
        if (pathname === '/api/events' && route.request().method() === 'GET') {
            return route.fulfill({ json: MOCK_EVENTS, headers: { 'X-Total-Count': '2' } });
        }
        return route.fulfill({ status: 401 });
    });
    await page.routeWebSocket('**/api/subscribe', () => {});
    errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto('/myevents');
    await expect(page.locator('#message-log .message').first()).toBeVisible();
});

test.afterEach(() => {
    expect(errors).toEqual([]);
});

test('header cells line up with the row cells', async ({ page }) => {
    const headerLefts = await cellLefts(page, 'header');
    const rowLefts = await cellLefts(page, 0);
    const diffs = CELL_SELECTORS.map((sel, i) =>
        headerLefts[i] !== rowLefts[i]
            ? `${sel} (header ${headerLefts[i]} vs row ${rowLefts[i]})`
            : null,
    ).filter(Boolean);
    expect(rowLefts, `column alignment mismatch: ${diffs.join(', ') || 'none'}`).toEqual(
        headerLefts,
    );
});

test('the second row, which has a long IPv6 source, keeps its other columns aligned with the first row', async ({
    page,
}) => {
    await expect(page.locator('#message-log .message').nth(1)).toBeVisible();
    const firstRowLefts = await cellLefts(page, 0);
    const secondRowLefts = await cellLefts(page, 1);
    expect(secondRowLefts).toEqual(firstRowLefts);
});
