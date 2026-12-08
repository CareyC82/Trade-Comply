'use strict';

require('node:test')('polysilicon scope note is limited to US import results for relevant products', () => {
    const context = {};
    require('node:vm').runInNewContext(require('node:fs').readFileSync(
        require('node:path').join(__dirname, '../js/render-results.js'), 'utf8'
    ), context);
    const show = context.shouldShowUsPolysiliconNote;
    require('node:assert/strict').deepEqual([
        show('PV modules', { to: 'US', focus: 'import' }),
        show('polysilicon', { to: 'US', focus: 'export' }),
        show('solar cells', { to: 'AU' }),
        show('solar inverter', { to: 'US' }),
        show('polysilicon')
    ], [true, false, false, false, false]);
});

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const {
    buildTariffWatchModel,
    buildRouteTariffAlert,
    buildTariffRows,
    buildCurrentTariffRows,
    buildMarketCoverageRows,
    buildSpecialProgramRows,
    classifyTariffUse,
    getRateFreshness,
    describeRateTrust
} = require('../lib/tariff-watch');

const rootDir = path.join(__dirname, '..');

function readFile(relativePath) {
    return fs.readFileSync(path.join(rootDir, relativePath), 'utf8');
}

function readJson(relativePath) {
    return JSON.parse(readFile(relativePath));
}

function asArray(value) {
    return Array.isArray(value) ? value : [];
}

test('tariff watch model separates material rate changes from source/parser updates', () => {
    const status = readJson('data/duty-rate-sync-status.json');
    const dutyRates = readJson('data/duty-rates.json');
    const model = buildTariffWatchModel({ syncStatus: status, dutyRates, limit: 6 });

    assert.equal(model.rateChanges, status.counts.total_rate_changes);
    assert.equal(model.sourceUpdates, status.counts.total_changes);
    assert.match(model.headline, /No material duty-rate change|material tariff/i);
    assert.ok(model.metrics.some((metric) => metric.label === "Today's rate changes"));
    assert.ok(model.metrics.some((metric) => metric.label === 'Impacted routes'));
    assert.ok(model.metrics.some((metric) => metric.label === 'Action needed'));
    assert.ok(model.watchItems.length > 0);
    assert.ok(model.watchItems.every((item) => item.changeType && item.impact));
    assert.ok(model.automationActions.length > 0);
    assert.ok(model.automationActions.every((item) => item.country && item.nextAction));
    assert.ok(model.currentTariffRows.length > 0);
    assert.ok(model.marketTariffRows.length >= model.currentTariffRows.length);
    assert.ok(model.marketCoverageRows.length > 0);
    assert.equal(model.specialPrograms.length, 3);
});

test('tariff watch models EU adjusted-duty program without inferring broad HS eligibility', () => {
    const dutyRates = readJson('data/duty-rates.json');
    const programs = buildSpecialProgramRows(dutyRates);

    assert.deepEqual(programs.map((row) => row.marketKey), ['EU', 'DE', 'NL']);
    programs.forEach((program) => {
        assert.equal(program.originScope, 'United States');
        assert.equal(program.scopeStatus, 'official_annex_parsed');
        assert.match(program.scopeNote, /official Annex I\/II\/III|marked ex/i);
        assert.deepEqual(program.annexCounts, { annex_i: 150, annex_ii: 21, annex_iii: 71, quotas: 20 });
        assert.match(program.annexContentHash, /^[a-f0-9]{64}$/);
        assert.equal(program.treatments.length, 3);
        assert.deepEqual(program.declarationCodes.measureTypes, ['142', '145']);
        assert.equal(program.declarationCodes.preferenceCode, '300');
        assert.equal(program.declarationCodes.originDocument, 'U190');
    });
});

test('tariff watch surfaces official special-program Annex or origin-procedure changes', () => {
    const dutyRates = readJson('data/duty-rates.json');
    const model = buildTariffWatchModel({
        dutyRates,
        syncStatus: {
            counts: { total_rate_changes: 1, total_changes: 1 },
            runs: [{
                changes: [{
                    change_type: 'special_program_origin_procedure_change',
                    source_url: 'https://eur-lex.europa.eu/'
                }]
            }]
        }
    });
    assert.equal(model.specialProgramChanges.length, 1);
    assert.ok(model.watchItems.some((row) => /Origin evidence procedure changed/i.test(row.changeType)));
});

test('tariff watch names affected CN lines and quota order numbers', () => {
    const dutyRates = readJson('data/duty-rates.json');
    const model = buildTariffWatchModel({
        dutyRates,
        syncStatus: {
            counts: { total_rate_changes: 2, total_changes: 2 },
            runs: [{ changes: [
                { change_type: 'special_program_annex_change', affected_hs: ['850760'], added_hs: ['850760'] },
                { change_type: 'special_program_quota_change', affected_order_numbers: ['09.9001'], before_after: ['09.9001: 100 -> 50 Kilogram'] }
            ] }]
        }
    });
    assert.ok(model.watchItems.some((row) => /CN 850760/.test(row.product)));
    assert.ok(model.watchItems.some((row) => /Quota 09\.9001/.test(row.product) && /100 -> 50/.test(row.beforeAfter)));
});

test('tariff watch summarizes current maintained tariff rates for users', () => {
    const dutyRates = readJson('data/duty-rates.json');
    const tariffRows = buildCurrentTariffRows(dutyRates, 12);
    const coverageRows = buildMarketCoverageRows(dutyRates);

    assert.ok(tariffRows.length > 0);
    assert.ok(tariffRows.some((row) => row.importMarket === 'United States'));
    assert.ok(tariffRows.every((row) => row.baseRate && row.addOnRate && row.totalRate));
    assert.ok(tariffRows.every((row) => row.productGroup && row.trustLabel && row.trustTone));
    assert.ok(coverageRows.some((row) => row.country === 'China'));
    assert.ok(coverageRows.every((row) => row.rules > 0 && row.hsCoverage > 0));
    assert.ok(coverageRows.every((row) => row.coverageLabel && row.useCase && row.nextAction));
    assert.ok(coverageRows.every((row) => row.sourceMix && Number.isInteger(row.sourceMix.exact)));
    assert.ok(coverageRows.every((row) => row.useBuckets && Number.isInteger(row.useBuckets.quoteReady)));
});

test('tariff watch classifies market rows by practical use', () => {
    assert.equal(classifyTariffUse({
        rank: 3,
        confidence: 'official exact',
        sourceStatus: 'official'
    }).bucket, 'quote');
    assert.equal(classifyTariffUse({
        rank: 2,
        confidence: 'official heading only',
        sourceStatus: 'official'
    }).bucket, 'precheck');
    assert.equal(classifyTariffUse({
        rank: 0,
        confidence: 'pre-check estimate',
        sourceStatus: 'candidate'
    }).bucket, 'source');
});

test('tariff watch labels unverified exact-code candidates as pre-check only', () => {
    const trust = describeRateTrust({
        source_status: 'scope_check_required',
        confidence: 'Pre-check candidate',
        hs_code: '847950'
    }, '2026-07-14T00:00:00.000Z', new Date('2026-07-15T00:00:00.000Z'));

    assert.equal(trust.label, 'Pre-check candidate');
    assert.equal(trust.tone, 'candidate');
    assert.equal(trust.freshness.label, 'Fresh');
});

test('tariff watch exposes stale rate evidence instead of presenting it as current', () => {
    const freshness = getRateFreshness('2026-06-01T00:00:00.000Z', new Date('2026-07-14T00:00:00.000Z'));

    assert.match(freshness.label, /^Stale/);
    assert.equal(freshness.tone, 'stale');
    assert.equal(freshness.stale, true);
});

test('tariff watch expands exact HS overrides in market detail rows', () => {
    const dutyRates = readJson('data/duty-rates.json');
    const tariffRows = buildTariffRows(dutyRates);
    const chinaRows = tariffRows.filter((row) => row.marketKey === 'CN');
    const chinaCoverage = buildMarketCoverageRows(dutyRates).find((row) => row.marketKey === 'CN');
    const russiaRows = tariffRows.filter((row) => row.marketKey === 'RU');

    assert.ok(chinaRows.length > 3);
    assert.ok(chinaRows.some((row) => row.hsScope === '854231'));
    assert.equal(chinaCoverage.rules, chinaRows.length);
    assert.ok(russiaRows.length > 1);
    assert.ok(russiaRows.some((row) => row.hsScope === '854231'));
    assert.ok(russiaRows.some((row) => row.hsScope === '950450'));
});

test('tariff watch keeps gaming device HS coverage across maintained markets', () => {
    const dutyRates = readJson('data/duty-rates.json');
    const tariffRows = buildTariffRows(dutyRates);
    const tags = readJson('data/tags.json');
    const cases = readJson('data/cases.json');
    const maintainedMarkets = ['CN', 'US', 'EU', 'DE', 'NL', 'SG', 'MX', 'VN', 'MY', 'RU', 'TW', 'JP', 'KR', 'IN'];

    maintainedMarkets.forEach((marketKey) => {
        assert.ok(
            tariffRows.some((row) => row.marketKey === marketKey && row.hsScope.startsWith('950450')),
            `${marketKey} should cover gaming HS 950450`
        );
    });
    assert.ok(tags.some((tag) => tag.tag_id === 'CL-GAMING-001'));
    assert.ok(cases.some((row) => row.case_id === 'CASE-GAMING-GLOBAL-BASELINE'));
});

test('tariff watch priority HS coverage has no maintained market gaps', () => {
    const dutyRates = readJson('data/duty-rates.json');
    const maintainedMarkets = ['CN', 'US', 'EU', 'DE', 'NL', 'SG', 'MX', 'VN', 'MY', 'RU', 'TW', 'JP', 'KR', 'IN'];
    const priorityHs = [
        '847130',
        '847150',
        '850440',
        '850760',
        '851713',
        '851762',
        '852580',
        '852589',
        '852852',
        '854143',
        '854231',
        '854232',
        '854239',
        '847950',
        '901890',
        '902750',
        '950450'
    ];
    const matchesHs = (rule, hs) => {
        const normalizedHs = hs.replace(/\./g, '');
        return [
            ...asArray(rule.hs_prefixes),
            ...asArray(rule.exact_code_overrides).map((override) => override.hs_code)
        ].some((candidate) => {
            const normalizedCandidate = String(candidate || '').replace(/\./g, '');
            return normalizedHs.startsWith(normalizedCandidate) || normalizedCandidate.startsWith(normalizedHs);
        });
    };

    maintainedMarkets.forEach((marketKey) => {
        const marketRules = asArray(dutyRates.rules).filter((rule) => rule.import_country === marketKey);
        priorityHs.forEach((hs) => {
            assert.ok(
                marketRules.some((rule) => matchesHs(rule, hs)),
                `${marketKey} should cover priority HS ${hs}`
            );
        });
    });
});

test('route tariff alert uses country-specific watch context when no rate changed', () => {
    const status = readJson('data/duty-rate-sync-status.json');
    const alert = buildRouteTariffAlert(status, {
        from: 'CN',
        to: 'US',
        focus: 'import'
    });

    assert.match(alert.title, /Tariff Watch/);
    assert.match(alert.href, /tariff-watch\.html/);
    assert.doesNotMatch(alert.title, /undefined/);
});

test('tariff watch is exposed in primary navigation and result alerts', () => {
    [
        'index.html',
        'hscode.html',
        'post-entry.html',
        'post-entry-result.html',
        'opportunity.html',
        'electronics.html',
        'new-energy.html',
        'semiconductor.html',
        'data-center.html',
        'industrial-automation.html',
        'healthcare-lab.html',
        'tariff-watch.html'
    ].forEach((file) => {
        const html = readFile(file);
        assert.match(html, /nav-tariff-watch/, `${file} should expose nav-tariff-watch`);
        if (file !== 'tariff-watch.html') {
            assert.match(html, /tariff-watch\.html/, `${file} should link to Tariff Watch`);
        } else {
            assert.match(html, /aria-current="page">📈 Tariff Watch/, `${file} should mark Tariff Watch active`);
        }
    });

    assert.match(readFile('index.html'), /tariff-watch-alert-container/);
    assert.match(readFile('js/render-results.js'), /mountTariffWatchAlert/);
    assert.match(readFile('js/main.js'), /data-app="index\|hscode\|category\|post-entry\|opportunity\|tariff-watch\|trade-flow"/);
    assert.match(readFile('js/tariff-watch-page.js'), /Coverage by market/);
    assert.match(readFile('js/tariff-watch-page.js'), /tariff-watch\.html\?market=/);
    assert.match(readFile('js/tariff-watch-page.js'), /Back to market coverage/);
    assert.match(readFile('js/tariff-watch-page.js'), /How to read tariff coverage/);
    assert.match(readFile('js/tariff-watch-page.js'), /Exact HS lines/);
    assert.match(readFile('js/tariff-watch-page.js'), /How to use this tariff market/);
    assert.match(readFile('js/tariff-watch-page.js'), /Before filing/);
    assert.match(readFile('js/tariff-watch-page.js'), /Market tariff coverage summary/);
    assert.match(readFile('js/tariff-watch-page.js'), /Coverage upgrade next/);
    assert.match(readFile('js/tariff-watch-page.js'), /Special tariff programs/);
    assert.match(readFile('js/tariff-watch-page.js'), /Official Annex scope parsed/);
    assert.match(readFile('js/tariff-watch-page.js'), /Official Annex coverage/);
    assert.match(readFile('js/tariff-watch-page.js'), /codes\.measureTypes\.join/);
    assert.match(readFile('js/tariff-watch-page.js'), /Market tariff signal list/);
    assert.match(readFile('js/tariff-watch-page.js'), /Source trust/);
    assert.match(readFile('js/tariff-watch-page.js'), /Quote-ready screen/);
    assert.match(readFile('js/tariff-watch-page.js'), /Pre-check only/);
    assert.match(readFile('js/tariff-watch-page.js'), /Needs source \/ parser work/);
    assert.match(readFile('js/tariff-watch-page.js'), /Automation action list/);
    assert.match(readFile('js/tariff-watch-page.js'), /Exact HS lines/);
    assert.match(readFile('js/tariff-watch-page.js'), /Highest signal/);
    assert.match(readFile('js/tariff-watch-page.js'), /const introHtml = selectedMarket \? ''/);
    assert.match(readFile('js/tariff-watch-page.js'), /const adminHtml = selectedMarket \? ''/);
    assert.match(readFile('js/tariff-watch-page.js'), /data-market/);
    assert.match(readFile('js/tariff-watch-page.js'), /Origin:/);
    assert.doesNotMatch(readFile('js/tariff-watch-page.js'), /aria-live="polite"/);
    assert.doesNotMatch(readFile('js/tariff-watch-page.js'), /Current tariff snapshot/);
    assert.doesNotMatch(readFile('js/tariff-watch-page.js'), /Route change radar/);
});

test('tariff watch page exposes an effective-date selector and future-rate section', () => {
    const page = fs.readFileSync(path.join(__dirname, '..', 'js', 'tariff-watch-page.js'), 'utf8');
    assert.match(page, /tariff-as-of-date/);
    assert.match(page, /Future effective rates/);
    assert.match(page, /regulatory-route-impact\.json/);
    assert.match(page, /Regulatory changes affecting products and routes/);
    assert.match(page, /Re-check this route in Post-Entry/);
    assert.match(page, /post-entry\.html\?\$\{params\.toString\(\)\}/);
    assert.match(page, /upcomingTariffRows/);
});
