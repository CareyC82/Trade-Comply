'use strict';

const { test, expect } = require('@playwright/test');

async function submitProduct(page, description) {
    await page.goto('/can-i-sell-it.html');
    await page.getByLabel('Product name or short description').fill(description);
    await page.getByRole('button', { name: 'Show preliminary result' }).click();
    await expect(page.locator('#sell-result')).toBeVisible();
}

test('fictional sample opens without submitting or overwriting product and route inputs', async ({ page }) => {
    await page.goto('/can-i-sell-it.html');
    const description = page.getByLabel('Product name or short description');
    const market = page.getByLabel('Target market');
    await description.fill('My wired keyboard');
    await market.selectOption('EU');
    const preview = page.locator('#sell-sample-result');
    await expect(preview.getByText('Fictional example:')).toBeHidden();
    await preview.getByText('See a sample result').click();
    await expect(preview.getByText('Fictional example:')).toBeVisible();
    await expect(preview).toContainText('Ask your supplier for');
    await expect(preview).toContainText('Confirm before shipping');
    await expect(description).toHaveValue('My wired keyboard');
    await expect(market).toHaveValue('EU');
    await expect(page.locator('#sell-result')).toBeHidden();
});

test('national tariff fields follow the selected market without making the page look Australia-only', async ({ page }) => {
    await page.goto('/can-i-sell-it.html');
    await expect(page.locator('#sell-exact-hs-single-field')).toBeVisible();
    await expect(page.locator('#sell-exact-hs-au-field')).toBeHidden();
    await expect(page.locator('#sell-exact-hs-nz-field')).toBeHidden();
    await page.getByLabel('Target market').selectOption('ANZ');
    await expect(page.locator('#sell-exact-hs-single-field')).toBeHidden();
    await expect(page.locator('#sell-exact-hs-au-field')).toBeVisible();
    await expect(page.locator('#sell-exact-hs-nz-field')).toBeVisible();
    await page.getByLabel('Target market').selectOption('US');
    await expect(page.locator('#sell-exact-hs-single-field')).toBeVisible();
    await expect(page.locator('#sell-exact-hs-au-field')).toBeHidden();
    await expect(page.locator('#sell-exact-hs-nz-field')).toBeHidden();
});

test('supported product shows a preliminary result and channel-specific copy', async ({ page }) => {
    await submitProduct(page, 'Bluetooth smart watch with rechargeable lithium battery, no medical claims, for adults');
    await expect(page.locator('#sell-result')).toContainText('FCC authorization');
    await expect(page.locator('#sell-result')).toContainText('UN38.3');
    const amazonReason = await page.locator('#sell-channel-gate-reason').innerText();
    await page.locator('#sell-result-platform').selectOption('TikTok Shop');
    await expect(page.locator('#sell-summary-platform')).toHaveText('TikTok Shop');
    await expect(page.locator('#sell-channel-gate-reason')).toContainText('TikTok Shop');
    await expect(page.locator('#sell-channel-gate-reason')).not.toHaveText(amazonReason);
    const actionCard = page.locator('#sell-result > :first-child');
    await expect(actionCard.getByRole('heading', { name: 'Three things to do before you ship', exact: true })).toBeVisible();
    const steps = actionCard.getByRole('listitem');
    await expect(steps).toHaveCount(3);
    const expected = [
        ['Supplier or manufacturer:', 'View supplier checklist', 'sell-supplier-request'],
        ['Seller account or marketplace support:', 'View channel checks', 'sell-channel-decision'],
        ['Importer, customs broker or declarant:', 'View declarant handoff', 'sell-declarant-handoff']
    ];
    for (const [index, [owner, label, target]] of expected.entries()) {
        await expect(steps.nth(index)).toContainText(owner);
        await expect(steps.nth(index).getByRole('link', { name: label, exact: true })).toHaveAttribute('href', `#${target}`);
        await expect(page.locator(`#${target}`)).toBeVisible();
    }
    await expect(actionCard).toContainText('Purchase decision:');
    await expect(actionCard).toContainText('Next step:');
});

test('explicitly not designed for children does not trigger a specialist gate', async ({ page }) => {
    await submitProduct(page, 'Bluetooth speaker with rechargeable lithium battery, not designed for children');
    await expect(page.locator('#sell-result')).not.toContainText('High risk — specialist review');
    await expect(page.locator('#sell-result')).toContainText('Conditional');
});

test('wired no-battery products do not inherit radio or lithium actions', async ({ page }) => {
    await submitProduct(page, 'Wired-only USB hub with no battery, no Wi-Fi, no Bluetooth and no AC power, for adults');
    await expect(page.locator('.sell-action-summary')).not.toContainText('UN38.3');
    await expect(page.locator('.sell-action-summary')).toContainText('FCC Part 15B');
    await expect(page.locator('.sell-action-summary')).not.toContainText('FCC ID');
    await expect(page.locator('.sell-action-summary')).not.toContainText('RF exposure');
    await expect(page.locator('.sell-answer-summary')).toContainText('No lithium-battery restriction identified');
});

test('child-directed electronics remain specialist-gated in the actionable summary', async ({ page }) => {
    await submitProduct(page, 'Kids GPS watch with cellular, camera and rechargeable lithium battery');
    await expect(page.locator('#sell-result')).toContainText('High risk — specialist review');
    await expect(page.locator('.sell-action-summary')).toContainText(/DO NOT PURCHASE/i);
    await expect(page.locator('.sell-action-summary')).toContainText(/children|specialist/i);
});

test('unsupported product exits safely without creating a manual-review sales funnel', async ({ page }) => {
    await submitProduct(page, 'cotton summer dress');
    await expect(page.locator('#sell-result')).toContainText('Not enough information');
    await expect(page.locator('#sell-result')).toContainText('outside the current electronics');
    await expect(page.locator('#sell-open-review-email')).toHaveCount(0);
    await expect(page.locator('.sell-review-cta')).toContainText('Self-service handoff');
    await expect(page.locator('.sell-review-cta')).toContainText('does not certify the product');
});

test('Australia electrical result keeps RCM and EESS evidence in the self-service workflow', async ({ page }) => {
    await page.goto('/can-i-sell-it.html');
    await page.getByLabel('Product name or short description').fill('65W GaN wall charger with 100-240V AC input, no battery, for adults');
    await page.getByLabel('Target market').selectOption('AU');
    await page.getByRole('button', { name: 'Show preliminary result' }).click();
    await expect(page.locator('#sell-result')).toContainText(/RCM|EESS/);
    await expect(page.locator('.sell-review-cta')).toContainText('Self-service handoff');
    await expect(page.locator('.sell-review-cta')).not.toContainText('Get RCM certified by TraceWize');
    await expect(page.locator('#sell-open-review-email')).toHaveCount(0);
});

test('Amazon seller tasks remain separate from the GaN charger supplier request', async ({ page }) => {
    await page.goto('/can-i-sell-it.html');
    await page.getByLabel('Product name or short description').fill('65W GaN USB-C wall charger with 100-240V AC input and no battery.');
    await page.getByLabel('Target market').selectOption('US');
    await page.getByLabel('Sales channel').selectOption('Amazon');
    await page.getByRole('button', { name: 'Show preliminary result' }).click();

    const supplierRequest = page.locator('.sell-supplier-request');
    await expect(supplierRequest).toContainText('Electrical safety test report');
    await expect(supplierRequest).not.toContainText(/Amazon category|ASIN approval/);
    const channelDecision = page.locator('#sell-channel-decision');
    await expect(channelDecision).toContainText('Seller / account administrator');
    await expect(channelDecision).toContainText('Seller Central / Account Health');
    await expect(channelDecision).toContainText('MORE EVIDENCE NEEDED');
    await expect(page.locator('#sell-advanced-tools')).toContainText('Product / supplier evidence claims');
    await expect(page.locator('#sell-advanced-tools')).toContainText('Seller platform status');
});

test('declarant handoff stays separate from the supplier request and is locally downloadable', async ({ page }) => {
    await submitProduct(page, 'Bluetooth speaker with rechargeable lithium battery, for adults');
    await expect(page.locator('.sell-supplier-request')).toHaveCount(1);
    await expect(page.locator('.sell-declarant-handoff')).toHaveCount(1);
    await expect(page.locator('.sell-declarant-handoff')).toContainText('importer, broker or declarant');
    await expect(page.getByRole('button', { name: 'Download declarant handoff' })).toBeVisible();
});

test('print view exposes report metadata and technical sources while hiding preparation controls', async ({ page }) => {
    await submitProduct(page, 'Wi-Fi smart plug for AC mains, no battery, for adults');
    await expect(page.locator('.sell-report-metadata')).toContainText(/Report TW-/);
    await page.emulateMedia({ media: 'print' });
    await expect(page.locator('.sell-review-preparation')).toBeHidden();
    await expect(page.locator('.sell-result-details')).toHaveCSS('display', 'block');
    await expect(page.locator('.sell-report-metadata')).toBeVisible();
});

test('upload guard blocks too many files before any private transfer', async ({ page }) => {
    await submitProduct(page, 'Wi-Fi smart plug for AC mains, no battery, for adults');
    await page.locator('.sell-advanced-option').first().locator('summary').click();
    const files = Array.from({ length: 6 }, (_, index) => ({
        name: `report-${index}.pdf`, mimeType: 'application/pdf', buffer: Buffer.from(`%PDF-1.4\n${index}\n%%EOF`)
    }));
    await page.locator('#sell-evidence-files').setInputFiles(files);
    await expect(page.locator('#sell-evidence-preview')).toContainText('no more than 5 files');
});

test('mobile result and review actions do not overflow and remain touchable', async ({ page }, testInfo) => {
    test.skip(!testInfo.project.name.startsWith('mobile'), 'Mobile-only geometry assertion.');
    await submitProduct(page, 'Wi-Fi smart plug for AC mains, no battery, for adults');
    const geometry = await page.evaluate(() => ({
        scrollWidth: document.documentElement.scrollWidth,
        clientWidth: document.documentElement.clientWidth,
        actions: [...document.querySelectorAll('.sell-review-actions button,.sell-review-actions a,.sell-check-primary')]
            .filter((element) => element.offsetParent !== null)
            .map((element) => ({ width: element.getBoundingClientRect().width, height: element.getBoundingClientRect().height }))
    }));
    expect(geometry.scrollWidth).toBe(geometry.clientWidth);
    expect(geometry.actions.length).toBeGreaterThan(2);
    geometry.actions.forEach((action) => {
        expect(action.width).toBeGreaterThan(250);
        expect(action.height).toBeGreaterThanOrEqual(40);
    });
});

test('Australia exact tariff selector refreshes the result and links to Post-Entry', async ({ page }) => {
    await page.goto('/can-i-sell-it.html');
    await page.getByLabel('Product name or short description').fill('Portable Bluetooth speaker with rechargeable lithium battery, for adults');
    await page.getByLabel('Target market').selectOption('AU');
    await page.getByRole('button', { name: 'Show preliminary result' }).click();
    await page.locator('.sell-result-details').click();
    const selector = page.locator('[data-exact-tariff-select][data-market="AU"]').first();
    await expect(selector).toBeVisible();
    const value = await selector.locator('option:not([value=""])').first().getAttribute('value');
    await selector.selectOption(value);
    await expect(page.locator('#sell-result')).toContainText('official exact-line match');
    await expect(page.locator('#sell-result')).toContainText('not applied automatically');
    const href = await page.locator('a', { hasText: 'Open in Post-Entry' }).first().getAttribute('href');
    expect(href).toContain(`hs=${value}`);
    expect(href).toContain('to=AU');
});

test('New Zealand exact tariff, supplier request and local report actions stay connected', async ({ page }) => {
    await page.goto('/can-i-sell-it.html');
    await page.getByLabel('Product name or short description').fill('65W GaN USB-C charger with 100-240V AC input, no battery, for adults');
    await page.getByLabel('Target market').selectOption('NZ');
    await page.getByRole('button', { name: 'Show preliminary result' }).click();
    await page.locator('.sell-result-details').click();
    const selector = page.locator('[data-exact-tariff-select][data-market="NZ"]').first();
    await expect(selector).toBeVisible();
    const value = await selector.locator('option:not([value=""])').first().getAttribute('value');
    await selector.selectOption(value);
    await expect(page.locator('#sell-result')).toContainText('New Zealand Customs Service');
    await expect(page.locator('#sell-result')).toContainText('not applied automatically');
    await expect(page.locator('.sell-supplier-request')).toContainText(/electrical|adaptor|tariff/i);
    await expect(page.getByRole('button', { name: 'Download supplier request' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Print / Save PDF' })).toBeVisible();
});

test('ANZ comparison keeps shared evidence and local obligations separate', async ({ page }) => {
    await page.goto('/can-i-sell-it.html');
    await page.getByLabel('Product name or short description').fill('Power bank with rechargeable lithium battery, no wireless, for adults');
    await page.getByLabel('Target market').selectOption('ANZ');
    await page.getByRole('button', { name: 'Show preliminary result' }).click();
    const comparison = page.locator('.sell-anz-comparison');
    await expect(comparison).toContainText('Shared / reusable evidence');
    await expect(comparison).toContainText('Australia-specific actions');
    await expect(comparison).toContainText('New Zealand-specific actions');
    await expect(comparison).toContainText('Not automatically transferable');
    await page.locator('.sell-result-details').click();
    await expect(page.locator('[data-exact-tariff-select][data-market="AU"]').first()).toBeVisible();
    await expect(page.locator('[data-exact-tariff-select][data-market="NZ"]').first()).toBeVisible();
});

test('multi-market comparison requires explicit selection and separates local actions', async ({ page }) => {
    await page.goto('/can-i-sell-it.html');
    await page.getByLabel('Product name or short description').fill('Portable Bluetooth speaker with rechargeable lithium battery, for adults');
    await page.getByLabel('Assessment scope').selectOption('compare');
    await expect(page.getByLabel('Target market')).toBeHidden();
    await expect(page.locator('#sell-market-comparison')).toBeVisible();
    await expect(page.locator('input[name="comparisonMarket"]:checked')).toHaveCount(0);
    await page.getByRole('button', { name: 'Show preliminary result' }).click();
    await expect(page.locator('#sell-check-error')).toContainText('Select between 2 and 4 markets');
    await page.locator('input[name="comparisonMarket"][value="US"]').check();
    await page.locator('input[name="comparisonMarket"][value="EU"]').check();
    await page.locator('input[name="comparisonMarket"][value="AU"]').check();
    await expect(page.locator('[data-comparison-hs]')).toHaveCount(3);
    await page.locator('[data-comparison-hs][data-market="US"]').fill('85182100');
    await page.getByRole('button', { name: 'Show preliminary result' }).click();
    await expect(page.locator('#sell-check-error')).toContainText('United States HTS code must contain 10 digits');
    await page.locator('[data-comparison-hs][data-market="US"]').fill('8518210000');
    await page.locator('[data-comparison-hs][data-market="EU"]').fill('85182100');
    await page.locator('[data-comparison-hs][data-market="AU"]').fill('85182100');
    await page.getByRole('button', { name: 'Show preliminary result' }).click();
    const comparison = page.locator('.sell-market-comparison-result');
    await expect(comparison).toBeVisible();
    await expect(comparison).toContainText('United States-specific actions');
    await expect(comparison).toContainText('European Union-specific actions');
    await expect(comparison).toContainText('Australia-specific actions');
    await expect(comparison).toContainText('Shared / reusable evidence');
    await expect(comparison).toContainText('Not automatically transferable');
    await expect(page.locator('.sell-supplier-request')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Print / Save PDF' })).toBeVisible();
});

test('four-market comparison keeps exact tariff inputs and result cards separate', async ({ page }) => {
    await page.goto('/can-i-sell-it.html');
    await page.getByLabel('Product name or short description').fill('Portable Bluetooth speaker with rechargeable lithium battery, for adults');
    await page.getByLabel('Assessment scope').selectOption('compare');
    for (const market of ['US', 'EU', 'AU', 'NZ']) await page.locator(`input[name="comparisonMarket"][value="${market}"]`).check();
    const codes = { US: '8518210000', EU: '85182100', AU: '85182100', NZ: '85182190' };
    for (const [market, code] of Object.entries(codes)) await page.locator(`[data-comparison-hs][data-market="${market}"]`).fill(code);
    await page.getByRole('button', { name: 'Show preliminary result' }).click();
    await expect(page.locator('.sell-market-summary')).toHaveCount(4);
    await expect(page.locator('.sell-market-comparison-result')).toContainText('New Zealand-specific actions');
    await page.locator('.sell-result-details').click();
    await expect(page.locator('#sell-result')).toContainText('US · HS 8518210000');
    await expect(page.locator('#sell-result')).toContainText('EU · HS 85182100');
    await expect(page.locator('#sell-result')).toContainText('AU · HS 85182100');
    await expect(page.locator('#sell-result')).toContainText('NZ · HS 85182190');
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow).toBeLessThanOrEqual(1);
});

test('private workspace failure leaves the anonymous assessment usable', async ({ page }) => {
    await page.route('**/api/consumer/**', (route) => route.abort());
    await submitProduct(page, 'Bluetooth speaker with rechargeable lithium battery');
    await expect(page.locator('#sell-result')).toContainText(/Preliminary market-access result/i);
    await expect(page.locator('#sell-account-message')).toContainText('Private workspace server is unavailable');
});

async function completePaymentScreen(page) {
    await page.goto('/can-i-pay.html');
    const values = {
        buyer: 'Example Buyer LLC', buyerCountry: 'US', seller: 'Example Seller Ltd', sellerCountry: 'CN',
        payer: 'Example Buyer LLC', payerCountry: 'US', payee: 'Example Seller Ltd', payeeCountry: 'CN',
        goods: '500 model TW-65W USB-C GaN chargers', use: 'Retail sale to general consumers',
        origin: 'CN', destination: 'US', amount: '25000'
    };
    for (const [name, value] of Object.entries(values)) await page.locator(`[name="${name}"]`).fill(value);
    await page.locator('[name="incoterm"]').selectOption('FOB');
    await page.locator('[name="currency"]').selectOption('USD');
    await page.locator('[name="paymentMethod"]').selectOption('Bank transfer / T/T');
}

test('payment readiness starts with no document answer selected and treats omissions as unknown', async ({ page }) => {
    await completePaymentScreen(page);
    await expect(page.locator('#payment-document-checks input:checked')).toHaveCount(0);
    await page.getByRole('button', { name: 'Show payment readiness result' }).click();
    await expect(page.locator('#payment-readiness-result')).toContainText('Clarification Required');
    await expect(page.locator('#payment-readiness-result')).toContainText('not yet checked');
});

test('payment readiness returns bounded Ready only after explicit consistency answers', async ({ page }) => {
    await completePaymentScreen(page);
    for (const key of ['parties', 'amountCurrency', 'goods', 'incoterm', 'route']) {
        await page.locator(`[name="doc:${key}"][value="yes"]`).check();
    }
    await page.getByRole('button', { name: 'Show payment readiness result' }).click();
    const result = page.locator('#payment-readiness-result');
    await expect(result).toContainText('Ready');
    await expect(result).toContainText('not KYC/AML clearance');
    const href = await page.locator('#payment-open-email').getAttribute('href');
    const draft = decodeURIComponent(href);
    expect(draft).not.toContain('Example Buyer LLC');
    expect(draft).not.toContain('Example Seller Ltd');
    expect(draft).not.toContain('25000');
    expect(draft).not.toContain('TW-65W');
});

test('payment result can print and download a bounded supplier checklist', async ({ page }) => {
    await completePaymentScreen(page);
    await page.getByRole('button', { name: 'Show payment readiness result' }).click();
    await expect(page.getByRole('button', { name: 'Print / Save PDF' })).toBeVisible();
    await page.evaluate(() => { window.print = () => { document.body.dataset.printCalled = 'yes'; }; });
    await page.getByRole('button', { name: 'Print / Save PDF' }).click();
    await expect(page.locator('body')).toHaveAttribute('data-print-called', 'yes');
    const downloadPromise = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Download supplier checklist' }).click();
    const download = await downloadPromise;
    expect(download.suggestedFilename()).toMatch(/^tracewize-pay-\d+-supplier-checklist\.txt$/);
    await expect(page.locator('#payment-readiness-result')).toContainText('Open Can I Sell It?');
});

test('payment red flags stop the transaction without a bypass recommendation', async ({ page }) => {
    await completePaymentScreen(page);
    await page.locator('[name="flag:personalAccount"]').check();
    await page.getByRole('button', { name: 'Show payment readiness result' }).click();
    const result = page.locator('#payment-readiness-result');
    await expect(result).toContainText('Do Not Proceed Until Resolved');
    await expect(result).toContainText('independently verify');
    await expect(result).not.toContainText(/alternative account|third-country channel|split the payment/i);
});

test('payment readiness remains operable without mobile horizontal overflow', async ({ page }, testInfo) => {
    test.skip(!testInfo.project.name.startsWith('mobile'), 'Mobile-only geometry assertion.');
    await completePaymentScreen(page);
    await page.getByRole('button', { name: 'Show payment readiness result' }).click();
    const geometry = await page.evaluate(() => ({
        scrollWidth: document.documentElement.scrollWidth,
        clientWidth: document.documentElement.clientWidth,
        buttonHeight: document.querySelector('.sell-check-primary')?.getBoundingClientRect().height || 0
    }));
    expect(geometry.scrollWidth).toBe(geometry.clientWidth);
    expect(geometry.buttonHeight).toBeGreaterThanOrEqual(40);
});
