import { test, expect, type Page } from '@playwright/test';

async function authenticate(page: Page) {
    await page.addInitScript(() => {
        localStorage.setItem('token', 'test-token');
        localStorage.setItem('isAuthenticated', 'true');
    });
}

test.describe('saved queries list and modal', () => {
    let pageErrors: Error[];
    let queryRequests: number;

    const mockQueries = [
        { id: 'query-1', content: 'tcp.port == 80', description: 'HTTP query', active: true },
        { id: 'query-2', content: 'tcp.port == 443', description: 'HTTPS query', active: false },
    ];

    test.beforeEach(async ({ page }) => {
        pageErrors = [];
        queryRequests = 0;
        page.on('pageerror', (e) => pageErrors.push(e));

        await page.route('**/api/**', (route) => {
            const url = route.request().url();
            if (url.endsWith('/api/session')) {
                return route.fulfill({
                    json: {
                        user: { id: 'user-1', email: 'user@example.com' },
                        token: 'test-token',
                        permissions: [],
                    },
                });
            }
            if (url.endsWith('/api/queries')) {
                queryRequests++;
                return route.fulfill({ json: mockQueries });
            }
            return route.fulfill({ status: 401, json: {} });
        });
        await page.routeWebSocket('**/api/subscribe', () => {});
    });

    test.afterEach(() => {
        expect(pageErrors).toEqual([]);
    });

    test('does not fetch saved queries without a token', async ({ page }) => {
        await page.goto('/myqueries');

        await expect(page.locator('.queryList__title')).toHaveText('Saved Queries');
        await expect(page.locator('.queryList__item')).toHaveCount(0);
        await page.evaluate(
            () => new Promise<void>((resolve) => requestAnimationFrame(() => resolve())),
        );
        expect(queryRequests).toBe(0);
        await expect(page.locator('.toast')).toHaveCount(0);
    });

    test('clears saved queries on logout', async ({ page }) => {
        await authenticate(page);
        await page.goto('/myqueries');

        await expect(page.locator('.queryList__item')).toHaveCount(2);
        await page.getByRole('button', { name: 'Logout' }).click();
        await expect(page.locator('.queryList__item')).toHaveCount(0);
        await expect(page.locator('.toast')).toHaveCount(0);
        expect(await page.evaluate(() => localStorage.getItem('token'))).toBeNull();
    });

    test('loads saved queries after login without reloading the page', async ({ page }) => {
        await page.route('https://accounts.google.com/**', (route) => route.abort());
        await page.route('**/api/login', (route) =>
            route.fulfill({
                json: {
                    user: { id: 'user-1', email: 'user@example.com' },
                    token: 'login-token',
                    permissions: [],
                },
            }),
        );
        await page.addInitScript(() => {
            (window as any).google = {
                accounts: {
                    id: {
                        initialize: (options: {
                            callback: (response: { credential: string }) => void;
                        }) => {
                            (window as any).__googleCallback = options.callback;
                        },
                        renderButton: () => {},
                        prompt: () => {},
                    },
                },
            };
        });

        await page.goto('/myqueries');
        await expect(page.locator('.queryList__item')).toHaveCount(0);
        expect(queryRequests).toBe(0);

        await page.evaluate(() => (window as any).__googleCallback({ credential: 'token' }));
        await expect(page.locator('.queryList__item')).toHaveCount(2);
        expect(queryRequests).toBe(1);
    });

    test('renders a single dialog instance outside list items', async ({ page }) => {
        await authenticate(page);
        await page.goto('/myqueries');

        // Verify query items are rendered
        await expect(page.locator('.queryList__item')).toHaveCount(2);

        // There must be no QueryModal dialog inside list items
        await expect(page.locator('.queryList__item dialog')).toHaveCount(0);
        // And exactly one QueryModal dialog in the queries page view
        const queryDialog = page.locator(
            '.shell__body:not(.home .shell__body) dialog:has(.queryModal__form)',
        );
        await expect(queryDialog).toHaveCount(1);
    });

    test('cancelling edit does not mutate query in the list', async ({ page }) => {
        await authenticate(page);
        await page.goto('/myqueries');

        const firstItem = page.locator('.queryList__item').first();
        await expect(firstItem.locator('.queryList__content')).toHaveText('tcp.port == 80');

        // Click edit on the first query
        await firstItem.getByRole('button', { name: 'edit' }).click();

        const dialog = page.locator(
            '.shell__body:not(.home .shell__body) dialog:has(.queryModal__form)',
        );
        await expect(dialog).toBeVisible();

        // Edit the content field
        const contentInput = dialog.locator('label', { hasText: 'Content' }).locator('input');
        await contentInput.fill('tcp.port == 8080');

        // Click Cancel
        await dialog.getByRole('button', { name: 'Cancel' }).click();
        await expect(dialog).not.toBeVisible();

        // List item must retain original value without in-memory mutation
        await expect(firstItem.locator('.queryList__content')).toHaveText('tcp.port == 80');
    });

    test('query modal inputs do not use duplicate messages-input-box ID', async ({ page }) => {
        await authenticate(page);
        await page.goto('/myqueries');

        await expect(page.locator('.queryModal__form #messages-input-box')).toHaveCount(0);
    });
});
