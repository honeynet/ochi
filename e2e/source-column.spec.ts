import { test, expect } from '@playwright/test';

test.describe('event list source column', () => {
    let pageErrors: Error[];

    test.beforeEach(async ({ page }) => {
        pageErrors = [];
        page.on('pageerror', (e) => pageErrors.push(e));

        // No backend: answer API calls as unauthenticated and send two events on the stream.
        await page.route('**/api/**', (route) =>
            route.request().url().endsWith('/api/queries')
                ? route.fulfill({ json: [] })
                : route.fulfill({ status: 401, json: {} }),
        );
        await page.routeWebSocket('**/api/subscribe', (ws) => {
            const event = {
                sensorID: 'abcd1234',
                dstPort: 445,
                transport: 'tcp',
                rule: 'Rule: tcp dst port 445',
                handler: 'smb',
                timestamp: '2026-01-01T00:00:00Z',
                payload: 'dGVzdA==',
            };
            ws.send(JSON.stringify({ ...event, srcHost: '203.0.113.214', srcPort: '54321' }));
            ws.send(
                JSON.stringify({
                    ...event,
                    srcHost: '198.51.100.7',
                    srcPort: '40000',
                    srcPtr: 'scanner.example.',
                }),
            );
        });

        await page.goto('/');
        await expect(page.locator('.message')).toHaveCount(2);
    });

    test.afterEach(() => {
        expect(pageErrors).toEqual([]);
    });

    test('shows the full source address and keeps the port in the tooltip', async ({ page }) => {
        const sources = page.locator('.message .cell.source');

        await expect(sources.nth(0)).toHaveText('203.0.113.214');
        await expect(sources.nth(0)).toHaveAttribute('title', '203.0.113.214:54321');

        // A reverse DNS name stays in the tooltip, next to the address and port.
        await expect(sources.nth(1)).toHaveText('198.51.100.7');
        await expect(sources.nth(1)).toHaveAttribute(
            'title',
            'scanner.example. (198.51.100.7:40000)',
        );
    });

    // The column has to stay wide enough for an address once the Time column is there too.
    // The check runs in a wider monospace font as well, like the ones Linux uses, because
    // the default one on Windows is narrower and hides the problem.
    test('does not cut the address off at the default width', async ({ page }) => {
        const source = page.locator('.message .cell.source').first();
        const log = page.locator('#message-log');

        for (const font of ['monospace', 'Courier New']) {
            await page.addStyleTag({
                content: `.event-head, .message { font-family: '${font}', monospace !important; }`,
            });
            expect(
                await source.evaluate((el) => el.scrollWidth <= el.clientWidth),
                `address is cut off in ${font}`,
            ).toBe(true);
            // Rows still fit, so the Details link at the end is never clipped.
            expect(
                await log.evaluate((el) => el.scrollWidth <= el.clientWidth),
                `rows overflow the list in ${font}`,
            ).toBe(true);
        }
    });

    // The Source and Scanner tracks used to take every pixel the list gained, so widening
    // the pane moved Port, Handler, Scanner, End, Frames and Details away from the columns
    // on their left and opened a gap down the middle of the table (#236). Once a column can
    // show its content it has to stop growing, so the same columns stay put at any width.
    test('does not move the columns apart as the list is widened', async ({ page }) => {
        await page.setViewportSize({ width: 1920, height: 900 });

        const handle = page.locator('.handle');
        const columns = ['source', 'dest', 'handler', 'scanner', 'end', 'frames', 'details'];

        // Left edge of every column relative to the list, with the splitter dragged to x.
        async function layoutAt(x: number) {
            const box = await handle.boundingBox();
            if (!box) throw new Error('split handle not found');
            await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
            await page.mouse.down();
            await page.mouse.move(x, box.y + box.height / 2, { steps: 10 });
            await page.mouse.up();
            return page.evaluate((names) => {
                const left = document.querySelector('#message-log')!.getBoundingClientRect().left;
                const row = document.querySelector('.message')!;
                return {
                    list: Math.round(
                        document.querySelector('#message-log')!.getBoundingClientRect().width,
                    ),
                    offsets: names.map((n) =>
                        Math.round(
                            row.querySelector(`.cell.${n}`)!.getBoundingClientRect().left - left,
                        ),
                    ),
                };
            }, columns);
        }

        const wide = await layoutAt(1920 * 0.6);
        const wider = await layoutAt(1920 * 0.9);

        expect(wide.list).toBeGreaterThan(900);
        expect(wider.list, 'the second drag should widen the list').toBeGreaterThan(
            wide.list + 300,
        );
        expect(
            wider.offsets,
            `columns moved when the list went from ${wide.list}px to ${wider.list}px`,
        ).toEqual(wide.offsets);
    });
});
