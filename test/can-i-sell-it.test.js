'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const engine = require('../lib/can-i-sell-it');
const models = require('../lib/wearable-product-models');
const pageHelpers = require('../js/can-i-sell-it-page');

test('tariff result labels exact source evidence and keeps zero duty separate from tax and measures', () => {
    const script = fs.readFileSync(path.join(__dirname, '..', 'js', 'can-i-sell-it-page.js'), 'utf8');
    assert.match(script, /exact-line base customs duty/);
    assert.match(script, /Free applies to base customs duty only; VAT\/GST and other measures remain separate/);
    assert.match(script, /source checked/);
    assert.match(script, /official source/);
});

test('extracts material smart-wearable facts without inventing unknown answers', () => {
    const profile = engine.extractProfile('Bluetooth smart ring with a rechargeable lithium battery and sleep tracking. No medical claims.');
    assert.equal(profile.productType, 'smart_ring');
    assert.equal(profile.bluetooth, true);
    assert.equal(profile.battery, true);
    assert.equal(profile.healthMonitoring, true);
    assert.equal(profile.medicalClaim, false);
    assert.equal(profile.cellular, engine.UNKNOWN);
});

test('US connected battery wearable produces FCC and transport requirements', () => {
    const result = engine.assess({
        description: 'Bluetooth smart watch with rechargeable lithium battery. No medical claims.',
        market: 'US',
        platform: 'Amazon',
        attributes: {
            bluetooth: 'yes', wifi: 'no', cellular: 'no', battery: 'yes',
            healthMonitoring: 'no', medicalClaim: 'no', childUse: 'no', cameraMic: 'no'
        },
        documents: []
    });
    const ids = result.requirements.map((item) => item.id);
    assert.ok(ids.includes('fcc'));
    assert.ok(ids.includes('battery'));
    assert.equal(result.verdict, 'conditional');
    assert.match(result.shipping, /Restricted battery shipment/);
});

test('medical claims and child-directed use cannot receive a simple feasible verdict', () => {
    const result = engine.assess({
        description: 'Kids watch that diagnoses heart problems',
        market: 'EU',
        platform: 'TikTok Shop',
        attributes: {
            bluetooth: 'no', wifi: 'no', cellular: 'yes', battery: 'yes',
            healthMonitoring: 'yes', medicalClaim: 'yes', childUse: 'yes', cameraMic: 'yes'
        },
        documents: ['classification', 'red', 'rohs', 'mdr', 'battery', 'privacy', 'privacy_features']
    });
    assert.equal(result.verdict, 'high_risk');
    assert.ok(result.requirements.some((item) => item.id === 'mdr' && item.severity === 'high'));
});

test('preliminary result button is preceded by route assumptions and optional-details guidance', () => {
    const html = require('node:fs').readFileSync(require('node:path').join(__dirname, '../can-i-sell-it.html'), 'utf8');
    assert.match(html, /The preliminary result uses the selected market and route\. Review any preselected values.*optional commercial and shipment details later\.<\/p>\s*<button[^>]*>Show preliminary result/);
});

test('consumer page is reachable from the primary navigation and declares the dedicated app', () => {
    const root = path.join(__dirname, '..');
    const page = fs.readFileSync(path.join(root, 'can-i-sell-it.html'), 'utf8');
    assert.match(page, /data-app="can-i-sell-it"/);
    assert.match(page, /Small Parcel Check/);
    [
        'index.html', 'electronics.html', 'new-energy.html', 'semiconductor.html',
        'data-center.html', 'industrial-automation.html', 'healthcare-lab.html',
        'hscode.html', 'post-entry.html', 'post-entry-result.html',
        'opportunity.html', 'tariff-watch.html', 'trade-flow.html'
    ].forEach((file) => {
        const html = fs.readFileSync(path.join(root, file), 'utf8');
        assert.match(html, /nav-can-i-sell-it/, `${file} should link to the consumer pre-check`);
    });
});

test('home page declares stable self-service social metadata', () => {
    const page = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
    assert.match(page, /<title>TraceWize \| Self-Service Global Trade Compliance Pre-Screening<\/title>/);
    assert.match(page, /<link rel="canonical" href="https:\/\/tracewize\.com\/">/);
    assert.match(page, /property="og:url" content="https:\/\/tracewize\.com\/"/);
    assert.match(page, /property="og:title" content="TraceWize \| Self-Service Global Trade Compliance Pre-Screening"/);
    assert.match(page, /property="og:description" content="Self-service product and trade-route pre-screening/);
    assert.doesNotMatch(page.match(/<head>[\s\S]*?<\/head>/i)?.[0] || '', /New Energy &amp; Clean Tech/);
});

test('quick questions do not preselect Not sure', () => {
    const script = fs.readFileSync(path.join(__dirname, '..', 'js', 'can-i-sell-it-page.js'), 'utf8');
    assert.doesNotMatch(script, /profile\[key\]\s*===\s*['"]unknown['"][\s\S]{0,80}checked/);
});

test('ANZ flow exposes separate exact tariff inputs and validates filing-code length', () => {
    const root = path.join(__dirname, '..');
    const page = fs.readFileSync(path.join(root, 'can-i-sell-it.html'), 'utf8');
    const script = fs.readFileSync(path.join(root, 'js', 'can-i-sell-it-page.js'), 'utf8');
    assert.match(page, /id="sell-exact-hs-au"[^>]*placeholder="8 digits"/);
    assert.match(page, /id="sell-exact-hs-nz"[^>]*placeholder="8 digits"/);
    assert.match(script, /validateExactHsInputs/);
    assert.match(script, /must contain.*digits/);
    assert.match(script, /exactHsCodeAu:\s*normalizeExactHs/);
    assert.match(script, /exactHsCodeNz:\s*normalizeExactHs/);
    assert.match(script, /data-exact-tariff-select/);
    assert.match(script, /Open in Post-Entry/);
    assert.match(script, /Preferences, concessions and additional measures/);
    assert.match(script, /reviewed/);
});

test('hidden destination tariff fields cannot be forced visible by the shared form layout', () => {
    const css = fs.readFileSync(path.join(__dirname, '..', 'css', 'style.css'), 'utf8');
    assert.match(css, /\.sell-check-field\[hidden\]\s*\{\s*display:\s*none\s*!important;/);
});

test('quick-question priorities remove duplicate product facts before limiting the list', () => {
    const priorities = pageHelpers.dedupeQuestionKeys([
        ...models.getProduct('smart_watch').priorityQuestions,
        'childUse',
        'medicalClaim'
    ]);
    assert.equal(priorities.filter((key) => key === 'childUse').length, 1);
    assert.equal(new Set(priorities.slice(0, 2)).size, priorities.slice(0, 2).length);
});

test('consumer page shows preliminary value before optional supplier evidence', () => {
    const page = fs.readFileSync(path.join(__dirname, '..', 'can-i-sell-it.html'), 'utf8');
    const script = fs.readFileSync(path.join(__dirname, '..', 'js', 'can-i-sell-it-page.js'), 'utf8');
    assert.match(page, /Initial coverage/);
    assert.match(page, /Maintained market coverage includes the United States, European Union, Australia and New Zealand/i);
    assert.match(script, /renderFactQuestions/);
    assert.match(script, /renderEvidenceQuestions\(preliminary\.profile\)/);
    assert.match(script, /renderAssessment\(preliminary\)/);
    assert.match(page, /Improve accuracy/);
});

test('result page uses preliminary seller language and direct sales-channel comparison', () => {
    const script = fs.readFileSync(path.join(__dirname, '..', 'js', 'can-i-sell-it-page.js'), 'utf8');
    assert.match(script, /Preliminary market-access result/);
    assert.doesNotMatch(script, /Can I legally sell it\?/);
    assert.match(script, /Can I list it on this channel\?/);
    assert.match(script, /What should I verify before paying\?/);
    assert.match(script, /id="sell-result-platform"/);
    assert.match(script, /latestAssessmentInput\s*=\s*\{\s*\.\.\.latestAssessmentInput,\s*platform,\s*evidenceAnswers: currentEvidenceAnswers\s*\}/);
    assert.match(script, /Platform check/);
    assert.match(script, /Overall listing status/);
    assert.match(script, /Channel-specific next steps/);
    assert.match(script, /updateChannelView\(nextAssessment, \{ previousPlatform, previousAssessment \}\)/);
    assert.doesNotMatch(script, /latestAssessmentInput\s*=\s*\{\s*\.\.\.latestAssessmentInput,\s*platform\s*\};\s*renderAssessment/s);
});

test('result requirements expose mandatory, scope-check, advisory and future labels', () => {
    const script = fs.readFileSync(path.join(__dirname, '..', 'js', 'can-i-sell-it-page.js'), 'utf8');
    const css = fs.readFileSync(path.join(__dirname, '..', 'css', 'style.css'), 'utf8');
    ['Mandatory requirement', 'Scope check required', 'Advisory', 'Future requirement'].forEach((label) => assert.match(script, new RegExp(label)));
    ['scope_check', 'advisory', 'future'].forEach((status) => assert.match(css, new RegExp(`sell-requirement--${status}`)));
});

test('seller conclusion uses four bounded result states and warns outside initial coverage', () => {
    const unsupported = engine.assess({
        description: 'cotton summer dress', market: 'US', platform: 'Amazon',
        assessmentMode: 'quick', blockingQuestionKeys: []
    });
    const child = engine.assess({
        description: 'children smart watch with GPS and battery', market: 'US', platform: 'Amazon',
        assessmentMode: 'quick', blockingQuestionKeys: [], attributes: { childUse: 'yes' }
    });
    assert.equal(unsupported.coverageStatus.supported, false);
    assert.equal(unsupported.sellerConclusion.code, 'not_enough_information');
    assert.equal(child.sellerConclusion.code, 'high_risk');
    assert.match(unsupported.disclaimer, /not customs or legal advice/i);
});

test('non-electronic launch exclusions never inherit an electronics sellability result', () => {
    ['cotton summer dress', 'red lipstick cosmetic', 'wooden toy building blocks'].forEach((description) => {
        const result = engine.assess({ description, market: 'US', platform: 'Amazon', assessmentMode: 'quick', blockingQuestionKeys: [] });
        assert.equal(result.coverageStatus.supported, false, description);
        assert.equal(result.coverageStatus.code, 'outside_initial_scope', description);
        assert.equal(result.sellerConclusion.code, 'not_enough_information', description);
        assert.match(result.coverageStatus.detail, /outside the current electronics and smart-device models/i);
    });
});

test('result uses a self-service declarant handoff instead of a manual-review CTA', () => {
    const script = fs.readFileSync(path.join(__dirname, '..', 'js', 'can-i-sell-it-page.js'), 'utf8');
    assert.match(script, /Self-service handoff/);
    assert.match(script, /Transaction and declarant route/);
    assert.match(script, /does not certify the product/);
    assert.doesNotMatch(script, /Prepare \/ Copy request/);
    const library = fs.readFileSync(path.join(__dirname, '..', 'lib', 'can-i-sell-it.js'), 'utf8');
    assert.match(library, /intentionally excludes supplier identity, pricing and uploaded files/);
    assert.match(library, /does not issue RCM approvals, certifications or registrations/);
    assert.doesNotMatch(script, /api\(['"]\/review/);
});

test('compliance review contact is local, encoded and inspectable before sending', () => {
    const contact = engine.buildReviewContact({
        description: 'Bluetooth watch & charger', origin: 'CN', market: 'US',
        platform: 'Amazon', productLabel: 'Smart watch', resultLabel: 'Conditional — evidence required'
    });
    assert.equal(contact.email, 'carey@tracewize.com');
    assert.match(contact.mailto, /^mailto:carey@tracewize\.com\?subject=/);
    assert.match(contact.mailto, /&body=/);
    assert.equal(decodeURIComponent(contact.mailto.split('&body=')[1]), contact.text);
    assert.match(contact.text, /intentionally excludes supplier identity, pricing and uploaded files/);
    assert.match(contact.text, /Nothing has been submitted automatically/);
});

test('prepared review contact adds only the entered non-confidential technical fields', () => {
    const contact = engine.buildReviewContact({
        description: 'Bluetooth speaker', origin: 'CN', market: 'AU', platform: 'Amazon',
        productLabel: 'Bluetooth speaker', resultLabel: 'Conditional', reviewService: 'Single Product Review',
        reviewDetails: { exactModel: 'SPK-100', power: 'USB-C 5V', wireless: 'Bluetooth 5.3', battery: 'BAT-02 18 Wh', documents: 'UN38.3, radio report', skuCount: 1 }
    });
    assert.match(contact.text, /Exact model: SPK-100/);
    assert.match(contact.text, /Battery: BAT-02 18 Wh/);
    assert.match(contact.text, /Number of SKUs: 1/);
    assert.doesNotMatch(contact.text, /supplier name|purchase price/i);
});

test('review brief distinguishes Match, Mismatch, Not provided and Provided — not verified without treating presence as authenticity', () => {
    const matrix = engine.buildEvidenceConsistencyMatrix({
        profile: { battery: true, bundledAdapter: true, bluetooth: true },
        supplierEvidence: [
            { status: 'incomplete_verification', checks: { model: true, holder: false }, extracted: { standards: ['IEC 62368-1'], batteryModel: 'BAT-02', adapterModel: '', radioModule: 'BT-M1', hardwareRevision: '' } }
        ]
    });
    assert.equal(matrix.find((item) => item.key === 'product_model').status, 'Match');
    assert.equal(matrix.find((item) => item.key === 'manufacturer').status, 'Mismatch');
    assert.equal(matrix.find((item) => item.key === 'standards').status, 'Unverified');
    assert.equal(matrix.find((item) => item.key === 'adapter').status, 'Provided — not verified');
    assert.equal(matrix.find((item) => item.key === 'hardware').status, 'Provided — not verified');
    const notProvided = engine.buildEvidenceConsistencyMatrix({
        profile: { battery: true, bundledAdapter: true }, supplierEvidence: []
    });
    assert.equal(notProvided.find((item) => item.key === 'adapter').status, 'Not provided');
    assert.equal(notProvided.find((item) => item.key === 'battery').status, 'Not provided');
    const brief = engine.buildComplianceReviewBrief({
        profile: { battery: true }, coverage: { supported: true }, verdict: 'conditional', requirements: [],
        supplierEvidence: [], documentGaps: [{ document: 'UN38.3' }], nextActions: ['Verify exact model']
    });
    assert.equal(brief.overall, 'Amber');
    assert.equal(brief.costTiming.status, 'Unknown');
});

test('review output explains that supplied files still need current product configuration and batch linkage', () => {
    const page = fs.readFileSync(path.join(__dirname, '..', 'js', 'can-i-sell-it-page.js'), 'utf8');
    assert.match(page, /Not provided means no supplier file was supplied/);
    assert.match(page, /current finished product, configuration or production batch/);
    const matrix = engine.buildEvidenceConsistencyMatrix({
        profile: {}, supplierEvidence: [{ checks: {}, extracted: { hardwareRevision: '' } }]
    });
    assert.match(matrix.find((item) => item.key === 'hardware').note, /production batch\/lot/i);
});

test('component consistency compares the same field across documents without spreading one mismatch to every row', () => {
    const matrix = engine.buildEvidenceConsistencyMatrix({
        profile: { battery: true, bundledAdapter: true, bluetooth: true },
        supplierEvidence: [
            { checks: { model: true, holder: true }, extracted: { model: 'SPK-100', manufacturer: 'Example Ltd', batteryModel: 'BAT-01', adapterModel: 'PA-65', radioModule: 'BT-M1', hardwareRevision: 'R2', standards: ['IEC 62368-1'] } },
            { checks: { model: true, holder: true }, extracted: { model: 'SPK-100', manufacturer: 'Example Ltd', batteryModel: 'BAT-02', adapterModel: 'PA-65', radioModule: 'BT-M1', hardwareRevision: 'R2', standards: ['UN 38.3'] } }
        ]
    });
    assert.equal(matrix.find((item) => item.key === 'battery').status, 'Mismatch');
    assert.equal(matrix.find((item) => item.key === 'adapter').status, 'Match');
    assert.equal(matrix.find((item) => item.key === 'radio_module').status, 'Match');
    assert.equal(matrix.find((item) => item.key === 'standards').status, 'Unverified');
});

test('review preparation lists only details relevant to the detected product and service', () => {
    const partial = engine.buildReviewPreparationStatus({
        profile: { bluetooth: true, battery: true, mainsPowered: false }, service: 'Single Product Review',
        reviewDetails: { exactModel: 'SPK-100', productNotes: 'Public product page', wireless: 'Bluetooth 5.3' }
    });
    assert.equal(partial.total, 5);
    assert.deepEqual(partial.missing, ['battery details', 'available document types (or state that none are available)']);
    const complete = engine.buildReviewPreparationStatus({
        profile: { bluetooth: true, battery: true }, service: 'Single Product Review',
        reviewDetails: { exactModel: 'SPK-100', productNotes: 'Public product page', wireless: 'Bluetooth 5.3', battery: 'BAT-02', documents: 'none available' }
    });
    assert.equal(complete.complete, true);
});

test('print report has stable metadata, A4 rules and excludes local preparation controls', () => {
    const script = fs.readFileSync(path.join(__dirname, '..', 'js', 'can-i-sell-it-page.js'), 'utf8');
    const css = fs.readFileSync(path.join(__dirname, '..', 'css', 'style.css'), 'utf8');
    assert.match(script, /sell-report-metadata/);
    assert.match(script, /Report \$\{escapeHtml\(reportId\)\}/);
    assert.match(script, /details\.open = true/);
    assert.match(css, /@page\s*\{\s*size:\s*A4/);
    assert.match(css, /\.sell-review-preparation[^}]*display:\s*none\s*!important/s);
});

test('human review recommendation changes by product range, evidence and ANZ electrical scope', () => {
    const range = engine.assess({
        description: 'Product range with three Bluetooth speaker SKUs and batteries', market: 'US', platform: 'Amazon',
        assessmentMode: 'quick', blockingQuestionKeys: []
    });
    assert.equal(range.serviceRecommendation.code, 'product_range_review');
    assert.equal(range.serviceRecommendation.service, 'Product Range Review');

    const evidence = engine.assess({
        description: 'Bluetooth speaker with rechargeable battery for adults', market: 'US', platform: 'Amazon',
        assessmentMode: 'quick', blockingQuestionKeys: [],
        supplierEvidence: { supplierModel: 'SPK-2', documentText: 'Model SPK-1' }
    });
    assert.equal(evidence.serviceRecommendation.code, 'supplier_document_review');
    assert.match(evidence.serviceRecommendation.reason, /supplier reports|consistent/i);

    const australia = engine.assess({
        description: '65W GaN wall charger with 100-240V AC input and no battery', market: 'AU', platform: 'Amazon',
        assessmentMode: 'quick', blockingQuestionKeys: []
    });
    assert.match(australia.serviceRecommendation.marketMessage, /RCM & EESS readiness review/);
    assert.match(australia.serviceRecommendation.boundary, /not certification or legal advice/i);
});

test('unknown singular model wording does not trigger a product range review', () => {
    const singleProductDescriptions = [
        'Adult-use portable Bluetooth speaker with a rechargeable lithium-ion battery and USB-C charging. Inventory is already held. Exact finished model is unconfirmed.',
        'Bluetooth speaker with rechargeable battery. Model number is unknown.',
        'One Bluetooth speaker model with a lithium-ion battery.',
        'Bluetooth speaker; exact model not yet provided; USB-C charging.'
    ];
    singleProductDescriptions.forEach((description) => {
        const result = engine.assess({
            description, market: 'US', origin: 'CN', platform: 'Amazon',
            assessmentMode: 'quick', blockingQuestionKeys: []
        });
        assert.equal(result.serviceRecommendation.code, 'single_product_review', description);
        assert.equal(result.serviceRecommendation.service, 'Single Product Review', description);
    });
});

test('explicit multiple product or model intent still triggers a product range review', () => {
    const rangeDescriptions = [
        'Three Bluetooth speaker models with rechargeable batteries.',
        'Multiple products in a portable audio launch.',
        'Bluetooth speaker assortment for Amazon.',
        'Product range with three Bluetooth speaker SKUs and batteries'
    ];
    rangeDescriptions.forEach((description) => {
        const result = engine.assess({
            description, market: 'US', origin: 'CN', platform: 'Amazon',
            assessmentMode: 'quick', blockingQuestionKeys: []
        });
        assert.equal(result.serviceRecommendation.code, 'product_range_review', description);
        assert.equal(result.serviceRecommendation.service, 'Product Range Review', description);
    });
});

test('review CTA has a one-column mobile action layout without fixed-width overflow', () => {
    const css = fs.readFileSync(path.join(__dirname, '..', 'css', 'style.css'), 'utf8');
    assert.match(css, /\.sell-review-actions\s*\{[^}]*display:\s*flex[^}]*flex-wrap:\s*wrap/s);
    assert.match(css, /@media\s*\(max-width:\s*760px\)[\s\S]*\.sell-review-actions\s*\{[^}]*grid-template-columns:\s*1fr/s);
    assert.match(css, /\.sell-review-actions button,\s*\.sell-review-actions a\s*\{[^}]*width:\s*100%[^}]*box-sizing:\s*border-box/s);
});

test('consumer result matrix stays differentiated across thirty products, six markets and four channels', () => {
    const products = engine.buildAssessmentMatrix();
    const channels = ['Amazon', 'TikTok Shop', 'Shopify / own store', 'Other marketplace'];
    const results = products.flatMap((entry) => channels.map((platform) => engine.assess({
        description: entry.label,
        market: entry.market,
        platform,
        assessmentMode: 'quick',
        blockingQuestionKeys: [],
        attributes: { productType: entry.productType, childUse: entry.productType.startsWith('kids_') ? 'yes' : 'no' }
    })));
    assert.equal(results.length, 720);
    assert.ok(results.every((result) => ['likely_eligible', 'conditional', 'high_risk'].includes(result.sellerConclusion.code)));
    assert.deepEqual(new Set(results.map((result) => result.platformDecision.code)), new Set(['evidence_needed', 'ready', 'policy_unknown', 'not_ready']));
});

test('known wireless and battery requirements lead the preliminary result before unanswered facts', () => {
    const result = engine.assess({
        description: 'Smart watch with Bluetooth, rechargeable lithium battery, heart-rate tracking and no medical claims.',
        market: 'US',
        platform: 'Amazon',
        assessmentMode: 'quick',
        blockingQuestionKeys: ['childUse', 'cellular']
    });
    assert.equal(result.sellerConclusion.code, 'conditional');
    assert.match(result.sellerConclusion.reason, /FCC authorization and RF-exposure evidence/);
    assert.match(result.sellerConclusion.reason, /UN38\.3 and carrier battery-shipping evidence/);
    assert.ok(result.unanswered.some((item) => item.key === 'childUse'));
    assert.doesNotMatch(result.sellerConclusion.reason, /^Is it designed for children\??$/i);
});

test('candidate HS prefixes are never promoted to an official exact-line match', () => {
    const signal = engine.findDutySignal({
        origin: 'CN', market: 'AU', hsCode: '8518',
        dutyRates: { rules: [{
            import_country: 'AU', origin_country: '*', hs_prefixes: ['8518'], base_rate: null,
            exact_code_overrides: [{ hs_code: '85182100', base_rate: 0.05, source_status: 'official_source_checked' }]
        }] }
    });
    assert.equal(signal.exact, false);
    assert.equal(signal.classificationRequired, true);
    assert.equal(signal.rate, 0.05);
    const exact = engine.findDutySignal({
        origin: 'CN', market: 'AU', hsCode: '85182100',
        dutyRates: { rules: [{
            import_country: 'AU', origin_country: '*', hs_prefixes: ['8518'], base_rate: null,
            exact_code_overrides: [{ hs_code: '85182100', base_rate: 0.05, source_status: 'official_source_checked' }]
        }] }
    });
    assert.equal(exact.exact, true);
});

test('ANZ landed-cost calculations use separate GST, valuation and NZ levy treatment', () => {
    const costs = {
        currency: 'NZD', quantity: 10, purchaseUnit: 150, saleUnit: 250,
        freightTotal: 100, insuranceTotal: 20, shippingMode: 'air'
    };
    const au = engine.estimateEconomics(costs, { rate: 0.05, importTaxBenchmarkRate: 0.10 }, 'AU');
    const nz = engine.estimateEconomics(costs, { rate: 0, importTaxBenchmarkRate: 0.15 }, 'NZ');
    assert.equal(au.customsValue, 1500);
    assert.equal(au.taxBase, 1695);
    assert.equal(au.importTax, 169.5);
    assert.equal(au.borderFeeBeforeTax, 0);
    assert.equal(nz.customsValue, 1500);
    assert.equal(nz.borderFeeBeforeTax, 51.81);
    assert.equal(nz.importTax, (1500 + 100 + 20 + 51.81) * 0.15);
});

test('transaction route triggers EU low-value PID handoff and item-based fees', () => {
    const input = {
        description: 'Bluetooth speaker with rechargeable lithium battery',
        origin: 'CN', shipsFrom: 'CN', market: 'EU', platform: 'Shopify / own store',
        customerType: 'B2C', fulfilment: 'direct', consignmentValue: 120, consignmentCurrency: 'EUR',
        importerRoute: 'platform', merchantPid: 'SKU-1', manufacturerPid: 'SPK-1', standardPid: '1234567890123', lineItems: 2,
        assessmentMode: 'quick', blockingQuestionKeys: [],
        costs: { currency: 'EUR', quantity: 1, purchaseUnit: 100, saleUnit: 180, dutyRate: 0, importTaxRate: 20 }
    };
    const result = engine.assess(input);
    const pid = result.routeRequirements.find((item) => item.id === 'eu_pid');
    assert.ok(pid);
    assert.match(pid.reason, /each model or variant actually shipped against the listing identifiers and supplier packaging or invoice/);
    assert.match(pid.reason, /declarant.*each entry line.*code applies if no standardised identifier exists/);
    assert.ok(result.routeRequirements.some((item) => item.id === 'eu_low_value_route'));
    assert.equal(result.economics.feeBreakdown.euTemporaryDuty, 6);
    assert.equal(result.economics.feeBreakdown.euHandlingFee, 4);
    assert.equal(result.transactionSummary.manufacturerPid, 'SPK-1');
    assert.ok(result.supplierRequest.items.some((item) => /C128|manufacturer model/i.test(item.document)));
});

test('US route separates current CPSC filing from future foreign IOR transition', () => {
    const result = engine.assess({
        description: "Children's electronic camera with Wi-Fi and rechargeable battery",
        origin: 'CN', shipsFrom: 'CN', market: 'US', platform: 'Amazon',
        customerType: 'B2C', fulfilment: 'direct', consignmentValue: 300, consignmentCurrency: 'USD',
        importerRoute: 'seller', cpscRoute: 'reference', assessmentMode: 'quick', blockingQuestionKeys: []
    });
    const cpsc = result.routeRequirements.find((item) => item.id === 'us_cpsc_efiling');
    const ior = result.routeRequirements.find((item) => item.id === 'us_foreign_ior');
    assert.equal(cpsc.requirementClass, 'scope_check');
    assert.match(cpsc.reason, /reference.*user-provided; not verified/);
    assert.match(cpsc.reason, /Disclaim only if applicable/);
    assert.match(cpsc.reason, /importer is responsible/);
    assert.match(cpsc.reason, /marketplace or fulfilment selection does not determine who is the importer of record or who sends CPSC or other PGA data through ACE/);
    assert.match(cpsc.reason, /Confirm both roles.*customs broker or carrier.*marketplace/);
    assert.match(cpsc.reason, /does not itself require retesting/);
    assert.match(cpsc.reason, /July 8, 2026.*January 8, 2027.*Foreign Trade Zone.*January 20, 2027.*Full or Reference PGA.*international mail that requires a certificate/);
    assert.match(cpsc.reason, /Do not assume the mail date applies to commercial express shipments/);
    assert.match(cpsc.reason, /International mail does not automatically qualify for Entry Type 13, even below the value ceiling/);
    assert.match(cpsc.reason, /Ask your customs broker or carrier.*requires formal entry or qualifies for the optional Entry Type 13 test/);
    assert.equal(ior.requirementClass, 'future');
    assert.match(ior.reason, /5 January 2027/);
    assert.match(ior.reason, /Before shipping, ask your carrier or customs broker/);
    assert.match(ior.reason, /Do not wait for an IOR form in Seller Central/);
});

test('Australia smart-device screen uses manufacture date and NZ calculates low-value levy', () => {
    const au = engine.assess({
        description: 'Wi-Fi security camera with microphone', origin: 'CN', shipsFrom: 'CN', market: 'AU', platform: 'Amazon',
        customerType: 'B2C', fulfilment: 'direct', manufacturedOn: '2026-03-04', assessmentMode: 'quick', blockingQuestionKeys: []
    });
    assert.match(au.routeRequirements.find((item) => item.id === 'au_smart_device').reason, /on or after/);
    const nz = engine.estimateEconomics({
        currency: 'NZD', quantity: 1, purchaseUnit: 500, saleUnit: 800, shippingMode: 'air', consignmentValue: 500
    }, { rate: 0, importTaxBenchmarkRate: 0.15 }, 'NZ');
    assert.equal(nz.borderFeeBeforeTax, 2.21);
    assert.match(nz.borderFeeStatus, /low-value air/);
});

test('consumer form exposes transaction facts and self-service handoff', () => {
    const page = fs.readFileSync(path.join(__dirname, '..', 'can-i-sell-it.html'), 'utf8');
    const script = fs.readFileSync(path.join(__dirname, '..', 'js', 'can-i-sell-it-page.js'), 'utf8');
    for (const id of ['sell-ships-from', 'sell-customer-type', 'sell-fulfilment', 'sell-consignment-value', 'sell-importer-route', 'sell-merchant-pid', 'sell-manufacturer-pid', 'sell-manufactured-on', 'sell-cpsc-route']) {
        assert.match(page, new RegExp(`id="${id}"`));
        assert.match(script, new RegExp(id));
    }
    assert.match(script, /Transaction and declarant route/);
    assert.match(script, /Self-service handoff/);
    assert.doesNotMatch(page, /Import Compliance Readiness Review → Product Range Review/);
});

test('Australia plus New Zealand returns two independent commercial estimates', () => {
    const dutyRates = require('../data/duty-rates.json');
    const result = engine.assessAnz({
        description: 'Bluetooth speaker with rechargeable lithium battery',
        origin: 'CN', market: 'ANZ', platform: 'Amazon', dutyRates,
        assessmentMode: 'quick', blockingQuestionKeys: [],
        attributes: { bluetooth: 'yes', battery: 'yes', childUse: 'no', medicalClaim: 'no' },
        costs: { currency: 'AUD', quantity: 20, purchaseUnit: 80, saleUnit: 160, freightTotal: 100, shippingMode: 'sea' }
    });
    assert.ok(result.economicsByMarket.AU);
    assert.ok(result.economicsByMarket.NZ);
    assert.equal(result.economicsByMarket.AU.importTaxRate, 0.10);
    assert.equal(result.economicsByMarket.NZ.importTaxRate, 0.15);
    assert.equal(result.economics, null);
    assert.match(result.economicsNote, /calculated separately/i);
});

test('result page exposes a copyable supplier evidence request', () => {
    const page = fs.readFileSync(path.join(__dirname, '..', 'can-i-sell-it.html'), 'utf8');
    const script = fs.readFileSync(path.join(__dirname, '..', 'js', 'can-i-sell-it-page.js'), 'utf8');
    assert.match(page, /Supplier \/ manufacturer legal name/);
    assert.match(script, /sell-copy-supplier-request/);
    assert.match(script, /supplierRequestText\(supplierRequest\)/);
    assert.match(script, /navigator\.clipboard\.writeText/);
});

test('supplier request can be copied or downloaded locally without changing its contents', () => {
    const request = engine.buildSupplierRequest({
        requirements: engine.marketRequirements('US', { productType: 'smart_watch', bluetooth: true, battery: true }),
        requiredModel: 'SW-01', market: 'US', platform: 'Amazon', profile: { bluetooth: true, battery: true }
    });
    assert.equal(pageHelpers.supplierRequestText(request), `${request.subject}\n\n${request.message}`);
    assert.equal(pageHelpers.supplierRequestFilename('Smart watch', 'US'), 'smart-watch-us-supplier-document-request.txt');
    const script = fs.readFileSync(path.join(__dirname, '..', 'js', 'can-i-sell-it-page.js'), 'utf8');
    assert.match(script, /sell-download-supplier-request/);
    assert.match(script, /Downloaded locally\. No supplier or pricing data was uploaded/);
});

test('consumer page degrades safely when the optional private API is unavailable', () => {
    const script = fs.readFileSync(path.join(__dirname, '..', 'js', 'can-i-sell-it-page.js'), 'utf8');
    assert.match(script, /Private workspace server is unavailable/);
    assert.match(script, /The assessment can continue without the files/);
    assert.match(script, /Sign in to upload and parse supplier evidence/);
});

test('supplier claims remain unverified until an exact-model file passes every check', () => {
    const result = engine.assess({
        description: 'Bluetooth smart watch with rechargeable lithium battery', market: 'US', platform: 'Amazon',
        assessmentMode: 'quick', blockingQuestionKeys: [], attributes: { productType: 'smart_watch', bluetooth: 'yes', battery: 'yes' },
        evidenceAnswers: { fccGrant: { value: 'yes' }, rfExposure: { value: 'yes' }, batteryTransport: { value: 'yes' } },
        supplierEvidence: { requiredModel: 'SW-01', files: [] }
    });
    assert.ok(result.supplierRequest.items.some((item) => /no verified exact-model file/.test(item.reason)));
    assert.notEqual(result.consumerConclusion.code, 'evidence_checked');
});

test('unreadable supplier files produce an explicit fail-closed result', () => {
    const files = engine.analyzeSupplierEvidence({
        market: 'US', requiredModel: 'SW-01', files: [{ name: 'blurred-fcc.pdf', type: 'application/pdf', status: 'parse_failed', parsing: { missingFields: ['readable document text'] } }]
    });
    assert.equal(files[0].status, 'unable_to_verify');
    assert.match(files[0].note, /could not be read.*searchable PDF/i);
    assert.equal(files[0].checks.model, false);
});

test('quick assessment only blocks on questions actually shown to the user', () => {
    const common = {
        description: 'Bluetooth smart watch with heart-rate tracking',
        market: 'US',
        platform: 'Amazon',
        assessmentMode: 'quick',
        blockingQuestionKeys: ['childUse']
    };
    const adult = engine.assess({
        ...common,
        attributes: { productType: 'smart_watch', childUse: 'no' }
    });
    const child = engine.assess({
        ...common,
        attributes: { productType: 'smart_watch', childUse: 'yes' }
    });

    assert.notEqual(adult.verdict, 'information_missing');
    assert.equal(child.verdict, 'high_risk');
    assert.notEqual(adult.procurement.label, child.procurement.label);
    assert.ok(adult.deferredQuestions.length > 0);
});

test('quick battery answer changes the small-parcel result', () => {
    const common = {
        description: 'Portable consumer electronic accessory',
        market: 'US',
        platform: 'Amazon',
        assessmentMode: 'quick',
        blockingQuestionKeys: ['battery']
    };
    const battery = engine.assess({ ...common, attributes: { productType: 'general_electronics', battery: 'yes' } });
    const noBattery = engine.assess({ ...common, attributes: { productType: 'general_electronics', battery: 'no' } });

    assert.notEqual(battery.shipping, noBattery.shipping);
});

test('confirmed no-wireless and no-battery facts remove FCC and UN38.3 evidence questions', () => {
    const profile = {
        productType: 'smart_glasses', bluetooth: false, wifi: false, cellular: false,
        battery: false, medicalClaim: false, childUse: false, cameraMic: false
    };
    const requirements = engine.marketRequirements('US', profile);
    const evidence = engine.evidenceQuestionsForRequirements(requirements);
    assert.ok(!requirements.some((item) => item.id === 'fcc'));
    assert.ok(!requirements.some((item) => item.id === 'battery'));
    assert.ok(!evidence.some((item) => ['fccGrant', 'rfExposure', 'batteryTransport'].includes(item.key)));
});

test('different electronics produce product-specific market and procurement decisions', () => {
    const common = {
        market: 'US',
        platform: 'Amazon',
        assessmentMode: 'quick',
        blockingQuestionKeys: []
    };
    const wireless = engine.assess({
        ...common,
        description: 'Bluetooth smart watch with rechargeable lithium battery. No medical claims.',
        attributes: { productType: 'smart_watch', bluetooth: 'yes', battery: 'yes', medicalClaim: 'no', childUse: 'no' }
    });
    const batteryOnly = engine.assess({
        ...common,
        description: 'Power bank with rechargeable lithium battery',
        attributes: { productType: 'power_bank', bluetooth: 'no', wifi: 'no', cellular: 'no', battery: 'yes' }
    });
    const passive = engine.assess({
        ...common,
        description: 'Consumer electronic accessory without battery or wireless connection',
        attributes: { productType: 'wearable_other', bluetooth: 'no', wifi: 'no', cellular: 'no', battery: 'no' }
    });

    assert.equal(wireless.marketDecision.code, 'radio_approval');
    assert.equal(batteryOnly.marketDecision.code, 'battery_controls');
    assert.equal(passive.marketDecision.code, 'classification_review');
    assert.notEqual(wireless.verdictLabel, batteryOnly.verdictLabel);
    assert.notEqual(batteryOnly.verdictLabel, passive.verdictLabel);
    assert.match(wireless.procurement.label, /FCC/i);
    assert.match(batteryOnly.procurement.label, /Lithium-battery transport/i);
    assert.match(passive.procurement.label, /customs classification/i);
});

test('consumer conclusion is driven by exact-model evidence answers', () => {
    const common = {
        description: 'Bluetooth smart watch with rechargeable lithium battery. No medical claims.',
        market: 'US',
        platform: 'Amazon',
        assessmentMode: 'quick',
        blockingQuestionKeys: [],
        attributes: {
            productType: 'smart_watch', bluetooth: 'yes', battery: 'yes',
            medicalClaim: 'no', childUse: 'no'
        }
    };
    const verified = engine.assess({
        ...common,
        evidenceAnswers: {
            fccGrant: { label: 'FCC ID / Grant', value: 'yes' },
            rfExposure: { label: 'RF exposure / SAR evidence', value: 'yes' },
            batteryTransport: { label: 'UN38.3 test summary', value: 'yes' }
        }
    });
    const missing = engine.assess({
        ...common,
        evidenceAnswers: {
            fccGrant: { label: 'FCC ID / Grant', value: 'no' },
            rfExposure: { label: 'RF exposure / SAR evidence', value: 'yes' },
            batteryTransport: { label: 'UN38.3 test summary', value: 'yes' }
        }
    });
    const unknown = engine.assess({
        ...common,
        evidenceAnswers: {
            fccGrant: { label: 'FCC ID / Grant', value: 'unknown' },
            rfExposure: { label: 'RF exposure / SAR evidence', value: 'yes' },
            batteryTransport: { label: 'UN38.3 test summary', value: 'yes' }
        }
    });

    assert.equal(verified.consumerConclusion.code, 'provisionally_ready');
    assert.match(verified.consumerConclusion.reason, /answers only/i);
    assert.equal(missing.consumerConclusion.code, 'not_yet');
    assert.equal(unknown.consumerConclusion.code, 'unable_to_confirm');
    assert.match(missing.consumerConclusion.reason, /FCC ID/);
});

test('uploaded exact-model files can upgrade a supplier claim to document-match checked', () => {
    const result = engine.assess({
        description: 'Bluetooth smart watch with rechargeable lithium battery. No medical claims.',
        market: 'US', platform: 'Amazon', assessmentMode: 'quick', blockingQuestionKeys: [],
        attributes: {
            productType: 'smart_watch', bluetooth: 'yes', battery: 'yes',
            medicalClaim: 'no', childUse: 'no'
        },
        evidenceAnswers: {
            fccGrant: { label: 'FCC ID / Grant', value: 'yes' },
            rfExposure: { label: 'RF exposure / SAR evidence', value: 'yes' },
            batteryTransport: { label: 'UN38.3 test summary', value: 'yes' }
        },
        supplierEvidence: {
            requiredModel: 'SW-100', supplierModel: 'SW-100',
            files: [
                { name: 'SW-100-FCC-report.pdf', type: 'application/pdf', status: 'parsed', parsing: { model: 'SW-100', manufacturer: 'Example Electronics', reportNumber: 'FCC-100', reportDate: '2026-06-01', standards: ['FCC Part 15'], modelMatch: true, documentKind: 'FCC', missingFields: [] } },
                { name: 'SW-100-UN38.3.pdf', type: 'application/pdf', status: 'parsed', parsing: { model: 'SW-100', manufacturer: 'Example Electronics', reportNumber: 'UN-100', reportDate: '2026-06-01', standards: ['UN38.3'], modelMatch: true, documentKind: 'UN38.3', missingFields: [] } }
            ]
        }
    });

    assert.equal(result.consumerConclusion.code, 'evidence_checked');
    assert.match(result.consumerConclusion.reason, /model-reference check/i);
});

test('assessment matrix covers thirty products across all six maintained markets', () => {
    const matrix = engine.buildAssessmentMatrix();
    assert.equal(matrix.length, 180);
    assert.deepEqual(new Set(matrix.map((item) => item.market)), new Set(['US', 'EU', 'JP', 'SG', 'AU', 'NZ']));
    assert.equal(new Set(matrix.map((item) => item.productType)).size, 30);

    const smartWatch = Object.fromEntries(matrix
        .filter((item) => item.productType === 'smart_watch')
        .map((item) => [item.market, item.evidenceQuestions.map((question) => question.key)]));
    assert.ok(smartWatch.US.includes('fccGrant'));
    assert.ok(smartWatch.EU.includes('redEvidence'));
    assert.ok(smartWatch.EU.includes('rohsEvidence'));
    assert.ok(smartWatch.EU.includes('euResponsiblePerson'));
    assert.ok(smartWatch.JP.includes('jpRadioEvidence'));
    assert.ok(smartWatch.SG.includes('sgImdaEvidence'));
    assert.ok(smartWatch.AU.includes('auRadioEvidence'));
    assert.ok(smartWatch.NZ.includes('nzRadioEvidence'));
    Object.values(smartWatch).forEach((questions) => assert.ok(questions.includes('batteryTransport')));
});

test('child-directed answer explains why specialist review overrides positive evidence answers', () => {
    const result = engine.assess({
        description: 'Bluetooth smart watch with rechargeable lithium battery. No medical claims.',
        market: 'US',
        platform: 'Amazon',
        assessmentMode: 'quick',
        blockingQuestionKeys: [],
        attributes: {
            productType: 'smart_watch', bluetooth: 'yes', battery: 'yes',
            medicalClaim: 'no', childUse: 'yes'
        },
        evidenceAnswers: {
            fccGrant: { label: 'FCC ID / Grant', value: 'yes' },
            rfExposure: { label: 'RF exposure / SAR evidence', value: 'yes' },
            batteryTransport: { label: 'UN38.3 test summary', value: 'yes' }
        }
    });

    assert.equal(result.consumerConclusion.code, 'specialist_review');
    assert.match(result.consumerConclusion.label, /Children’s product/);
    assert.match(result.consumerConclusion.reason, /Designed for children.*Yes/);
});

test('commercial conclusion distinguishes profitable, low-margin and loss-making products', () => {
    const assessCosts = (saleUnit) => engine.assess({
        description: 'Simple electronic accessory without battery',
        market: 'US',
        platform: 'Amazon',
        attributes: { productType: 'wearable_other', battery: 'no', bluetooth: 'no', wifi: 'no', cellular: 'no' },
        costs: {
            currency: 'USD', quantity: 100, purchaseUnit: 10, saleUnit,
            freightTotal: 100, otherImportTotal: 0, dutyRate: 0,
            importTaxRate: 0, platformFeeRate: 10, otherSellingUnit: 1
        }
    });

    assert.equal(assessCosts(25).commercialConclusion.code, 'profitable');
    assert.equal(assessCosts(14).commercialConclusion.code, 'low_margin');
    assert.equal(assessCosts(12).commercialConclusion.code, 'loss_making');
});

test('decision trace explains facts, evidence claims and final conclusion', () => {
    const result = engine.assess({
        description: 'Bluetooth smart watch with rechargeable lithium battery. No medical claims.',
        market: 'US', platform: 'Amazon', assessmentMode: 'quick', blockingQuestionKeys: [],
        attributes: { productType: 'smart_watch', bluetooth: 'yes', battery: 'yes', medicalClaim: 'no', childUse: 'no' },
        evidenceAnswers: {
            fccGrant: { label: 'FCC ID / Grant', value: 'yes' },
            rfExposure: { label: 'RF exposure / SAR evidence', value: 'yes' },
            batteryTransport: { label: 'UN38.3', value: 'unknown' }
        }
    });
    assert.ok(result.decisionTrace.some((step) => /Bluetooth.*FCC/.test(step)));
    assert.ok(result.decisionTrace.some((step) => /UN38\.3/.test(step)));
    assert.ok(result.decisionTrace.some((step) => /2 Yes.*1 Not sure/.test(step)));
    assert.match(result.decisionTrace.at(-1), /UNABLE TO CONFIRM/);
});

test('distinguishes all six supported wearable product models', () => {
    const samples = {
        smart_watch: 'Bluetooth smart watch',
        smart_ring: 'sleep tracking smart ring',
        fitness_tracker: 'fitness band activity tracker',
        kids_gps_watch: 'kids GPS watch with eSIM',
        earbuds: 'Bluetooth noise cancelling earbuds',
        smart_glasses: 'AR smart glasses with projected display'
    };
    Object.entries(samples).forEach(([expected, description]) => {
        assert.equal(engine.extractProfile(description).productType, expected);
    });
    assert.equal(models.listProducts().filter((item) => item.id !== 'wearable_other').length, 30);
});

test('detects the four adjacent consumer-electronics categories', () => {
    assert.equal(engine.detectProductType('65W GaN wall charger'), 'charger');
    assert.equal(engine.detectProductType('10000mAh power bank portable charger'), 'power_bank');
    assert.equal(engine.detectProductType('rechargeable LED facial beauty device'), 'beauty_device');
    assert.equal(engine.detectProductType("children's electronic camera"), 'kids_electronics');
});

test('Batch 1 electronics recognize common names and aliases', () => {
    const samples = {
        bluetooth_speaker: ['Bluetooth speaker', 'wireless portable speaker'],
        wireless_microphone: ['wireless lavalier microphone', 'UHF wireless mic'],
        security_camera: ['IP camera', 'CCTV camera'],
        wifi_router: ['wireless router', 'mesh Wi-Fi'],
        smart_plug: ['smart outlet', 'Wi-Fi plug'],
        smart_light: ['smart LED bulb', 'Bluetooth LED light'],
        wireless_keyboard: ['Bluetooth keyboard', '2.4GHz keyboard'],
        wireless_mouse: ['wireless mouse', 'Bluetooth mouse'],
        gaming_controller: ['game controller', 'wireless gamepad'],
        mini_projector: ['pico projector', 'portable projector'],
        usb_hub: ['USB hub', 'USB-C docking station'],
        tablet: ['tablet computer', 'iPad'],
        e_reader: ['e-book reader', 'Kindle'],
        portable_fan: ['rechargeable handheld fan', 'USB desk fan'],
        electric_shaver: ['electric razor', 'cordless beard trimmer']
    };
    Object.entries(samples).forEach(([expected, aliases]) => aliases.forEach((description) => {
        assert.equal(engine.detectProductType(description), expected, description);
    }));
});

test('Batch 1 model priority avoids adjacent-category conflicts', () => {
    assert.equal(engine.detectProductType("children's Wi-Fi tablet computer"), 'kids_electronics');
    assert.equal(engine.detectProductType('10000mAh portable charger power bank'), 'power_bank');
    assert.equal(engine.detectProductType('Bluetooth noise-cancelling earbuds'), 'earbuds');
    assert.equal(engine.detectProductType('Kindle e-reader tablet'), 'e_reader');
    assert.equal(engine.detectProductType('Bluetooth smart watch'), 'smart_watch');
    assert.equal(engine.detectProductType('Wi-Fi IP security camera with an AC power adapter'), 'security_camera');
    assert.equal(engine.detectProductType('Tablet computer supplied with a USB-C charger'), 'tablet');
});

test('common seller typos still resolve to the intended electronics model', () => {
    const samples = {
        bluetooth_speaker: 'Bluetooh speaker with USB charging',
        wireless_microphone: 'Wirless lapel microphone set',
        security_camera: 'Wi-Fi securty camera',
        wireless_keyboard: 'Bluetooth keybord',
        mini_projector: 'Portable projetor',
        tablet: 'Android tabelt computer'
    };
    Object.entries(samples).forEach(([expected, description]) => {
        assert.equal(engine.detectProductType(description), expected, description);
    });
});

test('additional seller spellings and adjacent aliases resolve conservatively', () => {
    const samples = {
        tablet: ['tablt device with wifi', 'tablet'],
        bluetooth_speaker: ['BT sound box with battery', 'bluetooth speeker'],
        wireless_microphone: ['wireless mircophone', 'lavalier mic'],
        wifi_router: ['wireless gateway', 'mesh router system'],
        usb_hub: ['Type-C dockingstation', 'Thunderbolt laptop dock']
    };
    Object.entries(samples).forEach(([expected, descriptions]) => descriptions.forEach((description) => {
        assert.equal(engine.extractProfile(description).productType, expected, description);
    }));
});

test('seller action plan gives a purchase decision, supplier request and immediate next step', () => {
    const supported = engine.assess({
        description: 'Bluetooth speaker with rechargeable lithium battery', market: 'US', platform: 'Amazon',
        assessmentMode: 'quick', blockingQuestionKeys: []
    });
    assert.match(supported.sellerActionPlan.purchase, /DO NOT PURCHASE|PROCEED/i);
    assert.match(supported.sellerActionPlan.supplier, /FCC|UN38|supplier request/i);
    assert.match(supported.sellerActionPlan.next, /Amazon|exact model|channel/i);

    const unsupported = engine.assess({
        description: 'cotton summer dress', market: 'US', platform: 'Amazon',
        assessmentMode: 'quick', blockingQuestionKeys: []
    });
    assert.match(unsupported.sellerActionPlan.purchase, /outside maintained coverage/i);
    assert.match(unsupported.sellerActionPlan.next, /compliance readiness review/i);
});

test('result page exposes the three actionable seller answers before technical details', () => {
    const script = fs.readFileSync(path.join(__dirname, '..', 'js', 'can-i-sell-it-page.js'), 'utf8');
    assert.match(script, /Three things to do before you ship/);
    assert.match(script, /Purchase decision:/);
    assert.match(script, /Supplier or manufacturer:/);
    assert.match(script, /Next step:/);
    for (const id of ['sell-supplier-request', 'sell-channel-decision', 'sell-declarant-handoff']) {
        assert.ok(script.includes(`href="#${id}"`));
        assert.ok(script.includes(`id="${id}"`));
    }
    assert.ok(script.indexOf('Three things to do before you ship') < script.indexOf('Core assessment answers'));
});

test('negative wired and battery descriptions do not trigger radio or lithium controls', () => {
    const profile = engine.extractProfile('Wired-only USB hub without battery, no wireless and no Bluetooth.');
    assert.equal(profile.productType, 'usb_hub');
    assert.equal(profile.bluetooth, false);
    assert.equal(profile.wifi, false);
    assert.equal(profile.radioTransmitter, false);
    assert.equal(profile.battery, false);
    const requirements = engine.marketRequirements('US', profile);
    assert.ok(!requirements.some((item) => item.id === 'fcc'));
    assert.ok(!requirements.some((item) => item.id === 'battery'));
    const listed = engine.extractProfile('Wired-only USB hub without Wi-Fi, Bluetooth, radio or battery.');
    assert.equal(listed.bluetooth, false);
    assert.equal(listed.wifi, false);
    assert.equal(listed.radioTransmitter, false);
    assert.equal(listed.battery, false);
    assert.ok(engine.marketRequirements('US', listed).some((item) => item.id === 'fcc_unintentional'));
});

test('negative child-audience wording does not trigger specialist review', () => {
    for (const description of ['Bluetooth speaker not designed for children', 'Smart watch for a general audience', 'Tablet not marketed to kids']) {
        const profile = engine.extractProfile(description);
        assert.equal(profile.childUse, false, description);
    }
});

test('Batch 1 attributes trigger radio, battery, mains and recording requirements', () => {
    const keyboard = engine.assess({ description: '2.4GHz wireless keyboard with rechargeable lithium battery', market: 'US', platform: 'Amazon', assessmentMode: 'quick', blockingQuestionKeys: [] });
    assert.ok(keyboard.requirements.some((item) => item.id === 'fcc'));
    assert.ok(keyboard.requirements.some((item) => item.id === 'battery'));

    const plug = engine.assess({ description: 'Wi-Fi smart plug with 100-240V AC input and no battery', market: 'EU', platform: 'Shopify / own store', assessmentMode: 'quick', blockingQuestionKeys: [] });
    assert.ok(plug.requirements.some((item) => item.id === 'red'));
    assert.ok(plug.requirements.some((item) => item.id === 'eu_electrical'));

    const camera = engine.assess({ description: 'Wi-Fi IP security camera with microphone and no battery', market: 'US', platform: 'Amazon', assessmentMode: 'quick', blockingQuestionKeys: [] });
    assert.ok(camera.requirements.some((item) => item.id === 'privacy_features'));
    assert.ok(camera.supplierRequest.items.some((item) => /Recording-feature disclosure/.test(item.document)));
});

test('Batch 1 Japan and Singapore use maintained general safety when no radio rule applies', () => {
    const japan = engine.assess({ description: 'Wi-Fi tablet computer with rechargeable lithium battery', market: 'JP', platform: 'Amazon', assessmentMode: 'quick', blockingQuestionKeys: [] });
    const singapore = engine.assess({ description: 'Bluetooth speaker with rechargeable lithium battery', market: 'SG', platform: 'TikTok Shop', assessmentMode: 'quick', blockingQuestionKeys: [] });
    const passiveHub = engine.assess({ description: 'Wired-only USB hub without battery or AC power', market: 'JP', platform: 'Amazon', assessmentMode: 'quick', blockingQuestionKeys: [] });
    assert.equal(japan.coverage, 'deep');
    assert.equal(singapore.coverage, 'deep');
    assert.equal(passiveHub.coverage, 'deep');
    assert.ok(passiveHub.requirements.some((item) => item.id === 'jp_product_safety'));
    assert.match(japan.marketCoverage.label, /Maintained product coverage for Japan/);
    assert.match(singapore.marketCoverage.label, /Maintained product coverage for Singapore/);
    assert.ok(japan.requirements.some((item) => item.id === 'jp_radio'));
    assert.ok(singapore.requirements.some((item) => item.id === 'sg_imda'));
});

test('Japan and Singapore camera or microphone checks link local privacy authorities', () => {
    const japan = engine.assess({ description: 'Wi-Fi IP security camera with microphone and no battery', market: 'JP', platform: 'Amazon', assessmentMode: 'quick', blockingQuestionKeys: [] });
    const singapore = engine.assess({ description: 'Wi-Fi IP security camera with microphone and no battery', market: 'SG', platform: 'TikTok Shop', assessmentMode: 'quick', blockingQuestionKeys: [] });
    const jpPrivacy = japan.requirements.find((item) => item.id === 'privacy_features');
    const sgPrivacy = singapore.requirements.find((item) => item.id === 'privacy_features');
    assert.ok(jpPrivacy.sources.some((source) => /ppc\.go\.jp/.test(source.url)));
    assert.ok(sgPrivacy.sources.some((source) => /pdpc\.gov\.sg/.test(source.url)));
    assert.equal(japan.coverage, 'deep');
    assert.equal(singapore.coverage, 'deep');
});

test('Batch 1 products expose seller-specific risk and supplier guidance', () => {
    const batchOne = [
        'bluetooth_speaker', 'wireless_microphone', 'security_camera', 'wifi_router', 'smart_plug',
        'smart_light', 'wireless_keyboard', 'wireless_mouse', 'gaming_controller', 'mini_projector',
        'usb_hub', 'tablet', 'e_reader', 'portable_fan', 'electric_shaver'
    ];
    batchOne.forEach((productType) => {
        const guidance = engine.guidanceForProduct(productType);
        assert.ok(guidance.risk.length > 30, productType);
        assert.match(guidance.supplier, /^Ask for /, productType);
    });
    const script = fs.readFileSync(path.join(__dirname, '..', 'js', 'can-i-sell-it-page.js'), 'utf8');
    assert.match(script, /What matters for this product\?/);
    assert.match(script, /Ask the supplier:/);
});

test('official-source freshness reports current, overdue and missing metadata states', () => {
    const current = engine.summarizeSourceFreshness([{ sources: [{ url: 'https://example.test/current', reviewedAt: '2026-08-17', confidence: 'official' }] }], Date.parse('2026-08-17'));
    const stale = engine.summarizeSourceFreshness([{ sources: [{ url: 'https://example.test/stale', reviewedAt: '2024-01-01', confidence: 'official' }] }], Date.parse('2026-08-17'));
    const missing = engine.summarizeSourceFreshness([{ sources: [{ url: 'https://example.test/missing', confidence: 'official' }] }], Date.parse('2026-08-17'));
    assert.equal(current.status, 'current');
    assert.equal(stale.status, 'review_overdue');
    assert.equal(missing.status, 'review_metadata_missing');
    const degraded = engine.summarizeSourceFreshness([{ sources: [{ url: 'https://example.test/last-good', reviewedAt: '2026-08-17', confidence: 'official', monitorStatus: 'last_good_degraded', lastGoodAt: '2026-08-16T00:00:00Z' }] }], Date.parse('2026-08-17'));
    assert.equal(degraded.status, 'using_last_good');
    assert.equal(degraded.degradedCount, 1);
    assert.equal(degraded.lastGoodThrough, '2026-08-16T00:00:00Z');
    const script = fs.readFileSync(path.join(__dirname, '..', 'js', 'can-i-sell-it-page.js'), 'utf8');
    assert.match(script, /Official-source maintenance/);
    assert.match(script, /Source review overdue/);
});

test('Singapore exact scope consumes rated voltage and power supplied by the user', () => {
    const within = engine.assess({
        description: 'Mini projector with 230 V AC input, rated 45 W, Wi-Fi and no battery', market: 'SG', origin: 'CN', platform: 'Other',
        attributes: { productType: 'mini_projector', mainsPowered: 'yes', bundledAdapter: 'no', ratedVoltage: 230, ratedPower: 45, wifi: 'yes', bluetooth: 'no', battery: 'no' }, documents: []
    });
    assert.equal(within.profile.ratedVoltage, 230);
    assert.equal(within.profile.ratedPower, 45);
    assert.ok(within.requirements.some((item) => item.id === 'sg_safety'));
    const outside = engine.assess({
        description: 'Mini projector with 300 V AC input, rated 45 W, Wi-Fi and no battery', market: 'SG', origin: 'CN', platform: 'Other',
        attributes: { productType: 'mini_projector', mainsPowered: 'yes', bundledAdapter: 'no', ratedVoltage: 300, ratedPower: 45, wifi: 'yes', bluetooth: 'no', battery: 'no' }, documents: []
    });
    assert.ok(!outside.requirements.some((item) => item.id === 'sg_safety'));
    const script = fs.readFileSync(path.join(__dirname, '..', 'js', 'can-i-sell-it-page.js'), 'utf8');
    assert.match(script, /type="number" name="\$\{key\}"/);
    assert.match(script, /await regulatorySnapshotsReady/);
});

test('power descriptions distinguish direct mains from a bundled adaptor and use the upper voltage range', () => {
    const adapter = engine.extractProfile('Mini projector with a bundled 45W USB-C power adapter rated 100-240V, no battery');
    assert.equal(adapter.mainsPowered, false);
    assert.equal(adapter.bundledAdapter, true);
    assert.equal(adapter.ratedVoltage, 240);
    assert.equal(adapter.ratedPower, 45);
    const singapore = engine.assess({ description: 'Mini projector with bundled adapter', market: 'SG', origin: 'CN', platform: 'Other', attributes: { ...adapter, productType: 'mini_projector' }, documents: [] });
    assert.ok(singapore.requirements.some((item) => item.id === 'sg_safety'));
});

test('Japan and Singapore screens attach local official requirements', () => {
    const japan = engine.assess({
        description: 'Bluetooth 65W wall charger with AC input and no battery',
        market: 'JP', origin: 'CN', platform: 'Amazon',
        attributes: { productType: 'charger', bluetooth: 'yes', wifi: 'no', mainsPowered: 'yes' },
        documents: []
    });
    const singapore = engine.assess({
        description: 'Bluetooth smart watch with lithium battery and no medical claims',
        market: 'SG', origin: 'CN', platform: 'TikTok Shop',
        attributes: {
            bluetooth: 'yes', wifi: 'no', cellular: 'no', battery: 'yes',
            healthMonitoring: 'no', medicalClaim: 'no', childUse: 'no', cameraMic: 'no'
        },
        documents: []
    });
    assert.equal(japan.coverage, 'deep');
    assert.ok(japan.requirements.some((item) => item.id === 'jp_radio' && item.sources[0].authority.includes('Japan')));
    assert.ok(japan.requirements.some((item) => item.id === 'jp_pse'));
    assert.equal(singapore.coverage, 'deep');
    assert.ok(singapore.requirements.some((item) => item.id === 'sg_imda' && item.sources[0].url.includes('imda.gov.sg')));
});

test('supplier evidence remains unverified unless model text matches and flags mismatches', () => {
    const matched = engine.analyzeSupplierEvidence({
        files: [{ name: 'FCC-report.pdf', type: 'application/pdf', size: 1200, status: 'parsed', parsing: { model: 'TW-01', modelMatch: true, documentKind: 'FCC', missingFields: ['report/issue date'] } }],
        requiredModel: 'TW-01',
        supplierModel: 'TW-01'
    });
    const mismatch = engine.analyzeSupplierEvidence({
        files: [{ name: 'UN38.3.pdf', type: 'application/pdf', size: 1200 }],
        requiredModel: 'TW-01',
        supplierModel: 'TW-02'
    });
    assert.equal(matched[0].status, 'incomplete_verification');
    assert.match(matched[0].note, /missing report\/issue date/i);
    assert.equal(mismatch[0].status, 'suspected_mismatch');
});

test('supplier request names missing and failed exact-model evidence', () => {
    const result = engine.assess({
        description: 'Bluetooth earbuds with rechargeable lithium battery.',
        market: 'US', platform: 'Amazon', assessmentMode: 'quick', blockingQuestionKeys: [],
        attributes: { productType: 'earbuds', bluetooth: 'yes', battery: 'yes', childUse: 'no' },
        evidenceAnswers: {
            amazonListingApproval: { value: 'yes' }, amazonDangerousGoods: { value: 'yes' },
            fccGrant: { value: 'yes' }, rfExposure: { value: 'yes' }, batteryTransport: { value: 'yes' }
        },
        supplierEvidence: {
            requiredModel: 'EB-10', supplierName: 'Example Electronics',
            files: [{
                name: 'fcc.pdf', type: 'application/pdf', status: 'parsed',
                parsing: { model: 'EB-10', manufacturer: 'Different Factory', reportNumber: 'R-1', reportDate: '2026-01-01', standards: ['FCC Part 15'], documentKind: 'FCC', modelMatch: true, missingFields: [] }
            }]
        }
    });
    assert.equal(result.supplierEvidence[0].status, 'verification_failed');
    assert.match(result.supplierEvidence[0].note, /holder does not match/i);
    assert.equal(result.consumerConclusion.code, 'not_yet');
    assert.equal(result.procurement.code, 'market_not_ready');
    assert.ok(result.supplierRequest.items.some((item) => /FCC/.test(item.document)));
    assert.ok(result.supplierRequest.items.some((item) => /UN38/.test(item.document)));
    assert.match(result.supplierRequest.message, /EB-10/);
});

test('seller platform tasks stay out of the supplier document request', () => {
    const charger = engine.assess({
        description: '65W GaN USB-C wall charger with 100-240V AC input and no battery.',
        origin: 'CN', market: 'US', platform: 'Amazon', assessmentMode: 'quick', blockingQuestionKeys: [],
        attributes: { productType: 'charger', mainsPowered: 'yes', battery: 'no', bluetooth: 'no', wifi: 'no' },
        documents: []
    });
    assert.ok(charger.supplierRequest.items.some((item) => /Electrical safety/.test(item.document)));
    assert.ok(!charger.supplierRequest.items.some((item) => /Amazon|ASIN|platform/i.test(item.document)));
    assert.doesNotMatch(charger.supplierRequest.message, /Amazon category|ASIN approval/);
    assert.match(charger.supplierRequest.message, /verified separately by the seller/i);
    assert.equal(charger.platformGateDecision.code, 'evidence_needed');
    assert.equal(charger.platformTasks[0].status, 'not_confirmed');
    assert.equal(charger.platformTasks[0].owner, 'Seller / account administrator');
    assert.match(charger.platformTasks[0].action, /Seller Central \/ Account Health/);
    assert.match(charger.platformTasks[0].action, /supplier reports or certificates/i);

    const batteryProduct = engine.assess({
        description: 'Bluetooth earbuds with rechargeable lithium battery',
        origin: 'CN', market: 'US', platform: 'Amazon', assessmentMode: 'quick', blockingQuestionKeys: [],
        attributes: { productType: 'earbuds', bluetooth: 'yes', wifi: 'no', battery: 'yes' },
        documents: []
    });
    assert.ok(batteryProduct.platformTasks.some((item) => item.key === 'amazonDangerousGoods'));
    assert.ok(!batteryProduct.supplierRequest.items.some((item) => /Amazon|FBA|ASIN/i.test(item.document)));
});

test('supplier request is complete only when all reviewable files pass', () => {
    const requirements = engine.marketRequirements('US', { productType: 'earbuds', bluetooth: true, wifi: false, cellular: false, battery: true });
    const evidenceAnswers = Object.fromEntries(engine.evidenceQuestionsForRequirements(requirements).map((question) => [question.key, { value: 'yes' }]));
    const files = ['FCC', 'UN38.3'].map((documentKind) => ({
        name: `${documentKind}.pdf`, type: 'application/pdf', status: 'parsed',
        parsing: { model: 'EB-10', manufacturer: 'Example Electronics', reportNumber: `R-${documentKind}`, reportDate: '2026-01-01', standards: ['Applicable standard'], documentKind, modelMatch: true, missingFields: [] }
    }));
    const checked = engine.analyzeSupplierEvidence({ files, requiredModel: 'EB-10', supplierName: 'Example Electronics', market: 'US' });
    const request = engine.buildSupplierRequest({ requirements, evidenceAnswers, supplierEvidence: checked, requiredModel: 'EB-10', market: 'US', platform: 'Shopify / own store', profile: { battery: true } });
    assert.equal(request.complete, true);
    assert.equal(request.items.length, 0);
});

test('platform rules are separated from legal market-access requirements', () => {
    const result = engine.assess({
        description: 'Bluetooth earbuds with lithium battery',
        market: 'US', origin: 'CN', platform: 'TikTok Shop',
        attributes: { productType: 'earbuds', bluetooth: 'yes', wifi: 'no', battery: 'yes', cameraMic: 'yes', wirelessCharging: 'no', noiseCancellation: 'no' },
        documents: []
    });
    assert.ok(result.platformRules.some((rule) => rule.id === 'tiktok-electronics'));
    assert.ok(result.platformRules.some((rule) => rule.id === 'tiktok-battery'));
    assert.ok(result.requirements.some((rule) => rule.id === 'fcc'));
});

test('FCC marketplace guidance uses the published effective and compliance dates', () => {
    const result = engine.assess({
        description: 'Bluetooth earbuds with lithium battery',
        market: 'US', origin: 'CN', platform: 'Amazon',
        attributes: { productType: 'earbuds', bluetooth: 'yes', wifi: 'no', battery: 'yes' },
        documents: []
    });
    const rule = result.platformRules.find((item) => item.id === 'amazon-fcc-id-readiness');
    assert.match(rule.action, /October 13, 2026/);
    assert.match(rule.action, /March 1, 2027/);
    assert.match(rule.action, /June 1, 2027/);
    assert.equal(rule.source.lifecycle.effectiveAt, '2026-10-13');
    assert.equal(rule.source.lifecycle.publishedAt, '2026-09-11');
});

test('Amazon rechargeable-lithium TIC guidance is scoped, channel-specific and does not imply blanket retesting', () => {
    const common = {
        description: 'Portable Bluetooth speaker with a rechargeable Li-ion battery and USB-C charging.',
        market: 'US', origin: 'CN', platform: 'Amazon', documents: []
    };
    const result = engine.assess(common);
    const rule = result.platformRules.find((item) => item.id === 'amazon-rechargeable-lithium-tic-readiness');
    assert.ok(rule);
    assert.match(rule.action, /rollout would be completed by November 16, 2026/);
    assert.match(rule.action, /Check the exact ASIN in Account Health/);
    assert.match(rule.action, /Amazon-authorized TIC provider/);
    assert.match(rule.action, /Existing test documents may first be submitted/);
    assert.match(rule.action, /new testing is needed only if the provider determines/i);
    assert.match(rule.action, /excludes NiMH, NiCd/);
    assert.match(rule.action, /does not determine TIC approval, insurance applicability or badge status/);
    assert.equal(rule.source.reviewedAt, '2026-11-16');
    assert.ok(!result.requirements.some((item) => item.id === rule.id));
    assert.ok(!engine.assess({ ...common, platform: 'Shopify / own store' }).platformRules.some((item) => item.id === rule.id));
});

test('Amazon rechargeable-lithium TIC guidance covers maintained listed categories without treating controllers as consoles', () => {
    const covered = [
        'Rechargeable Li-ion Wi-Fi security camera.',
        'Rechargeable LiPo video doorbell.',
        'Tablet computer with a rechargeable Li-ion battery.',
        'Bluetooth headset with a rechargeable Li-ion pouch battery.'
    ];
    covered.forEach((description) => {
        const result = engine.assess({ description, market: 'US', origin: 'CN', platform: 'Amazon', documents: [] });
        assert.ok(result.platformRules.some((item) => item.id === 'amazon-rechargeable-lithium-tic-readiness'), description);
    });

    const controller = engine.assess({
        description: 'Wireless gaming controller with a rechargeable Li-ion pouch battery.',
        market: 'US', origin: 'CN', platform: 'Amazon', documents: []
    });
    assert.ok(!controller.platformRules.some((item) => item.id === 'amazon-rechargeable-lithium-tic-readiness'));
});

test('TikTok Shop electronics guidance distinguishes seller-role evidence and exact radio model', () => {
    const result = engine.assess({
        description: 'Bluetooth earbuds with rechargeable lithium battery',
        market: 'US', origin: 'CN', platform: 'TikTok Shop', documents: []
    });
    const rule = result.platformRules.find((item) => item.id === 'tiktok-electronics');
    assert.ok(rule);
    assert.match(rule.action, /Qualification Center/);
    assert.match(rule.action, /Manufacturers, importers and repackers/);
    assert.match(rule.action, /Certificate of Conformity/);
    assert.match(rule.action, /two-year window/);
    assert.match(rule.action, /Resellers/);
    assert.match(rule.action, /365-day window/);
    assert.match(rule.action, /FCC ID correspond to the exact listed model/);
    assert.match(rule.action, /does not establish legal approval or guarantee listing acceptance/);
    assert.equal(rule.source.reviewedAt, '2026-11-16');
    assert.ok(!result.requirements.some((item) => item.id === rule.id));
});

test('Amazon rechargeable-lithium TIC guidance respects explicit policy exclusions', () => {
    const excludedDescriptions = [
        'AC-only Bluetooth speaker with no battery.',
        'Bluetooth speaker powered by a rechargeable NiMH battery.',
        'Bluetooth headset using a cylindrical lithium battery.',
        'Bluetooth speaker that is a medical device with a rechargeable Li-ion battery.'
    ];
    excludedDescriptions.forEach((description) => {
        const result = engine.assess({ description, market: 'US', origin: 'CN', platform: 'Amazon', documents: [] });
        assert.ok(!result.platformRules.some((item) => item.id === 'amazon-rechargeable-lithium-tic-readiness'), description);
    });
});

test('sales channels produce distinct visible listing decisions', () => {
    const common = {
        description: 'Bluetooth earbuds with lithium battery',
        market: 'US', origin: 'CN',
        attributes: { productType: 'earbuds', bluetooth: 'yes', wifi: 'no', battery: 'yes' },
        documents: []
    };
    const amazon = engine.assess({ ...common, platform: 'Amazon' });
    const tiktok = engine.assess({ ...common, platform: 'TikTok Shop' });
    const ownStore = engine.assess({ ...common, platform: 'Shopify / own store' });
    const other = engine.assess({ ...common, platform: 'Other marketplace' });

    assert.equal(amazon.platformGateDecision.code, 'evidence_needed');
    assert.match(amazon.platformGateDecision.reason, /dangerous-goods/i);
    assert.equal(tiktok.platformGateDecision.code, 'evidence_needed');
    assert.match(tiktok.platformGateDecision.reason, /battery-declaration/i);
    assert.equal(ownStore.platformGateDecision.code, 'ready');
    assert.match(ownStore.platformGateDecision.reason, /legal market access/i);
    assert.equal(other.platformGateDecision.code, 'policy_unknown');
    assert.ok([amazon, tiktok, ownStore, other].every((item) => item.platformDecision.code === 'not_ready'));
    assert.match(amazon.platformDecision.label, /Amazon category, ASIN and dangerous-goods/i);
    assert.match(amazon.platformDecision.reason, /dangerous-goods/i);
    assert.match(tiktok.platformDecision.label, /TikTok Shop electronics qualification and battery declaration/i);
    assert.match(tiktok.platformDecision.reason, /battery-declaration/i);
    assert.match(ownStore.platformDecision.label, /No marketplace approval gate/i);
    assert.match(ownStore.platformDecision.reason, /responsible for legal market access/i);
    assert.match(other.platformDecision.label, /Confirm this marketplace’s policy/i);
    assert.match(other.platformDecision.reason, /marketplace is not identified/i);
    assert.equal(new Set([amazon, tiktok, ownStore, other].map((item) => item.platformDecision.label)).size, 4);
});

test('platform evidence answers produce ready, evidence-needed and not-ready states', () => {
    const common = {
        description: 'Bluetooth earbuds with lithium battery',
        market: 'US', origin: 'CN', platform: 'Amazon',
        attributes: { productType: 'earbuds', bluetooth: 'yes', wifi: 'no', battery: 'yes' },
        documents: [], assessmentMode: 'quick', blockingQuestionKeys: []
    };
    const questions = engine.platformEvidenceQuestions('Amazon', engine.assess(common).profile);
    assert.deepEqual(questions.map((item) => item.key), ['amazonListingApproval', 'amazonDangerousGoods']);

    const ready = engine.assess({
        ...common,
        evidenceAnswers: {
            fccGrant: 'yes', rfExposure: 'yes', batteryTransport: 'yes',
            amazonListingApproval: 'yes', amazonDangerousGoods: 'yes'
        }
    });
    const blocked = engine.assess({
        ...common,
        evidenceAnswers: {
            fccGrant: 'yes', rfExposure: 'yes', batteryTransport: 'yes',
            amazonListingApproval: 'no', amazonDangerousGoods: 'yes'
        }
    });
    const uncertain = engine.assess({
        ...common,
        evidenceAnswers: {
            fccGrant: 'yes', rfExposure: 'yes', batteryTransport: 'yes',
            amazonListingApproval: 'yes', amazonDangerousGoods: 'unknown'
        }
    });

    assert.equal(ready.platformDecision.answer, 'READY TO LIST');
    assert.equal(blocked.platformDecision.answer, 'NOT READY TO LIST');
    assert.equal(uncertain.platformDecision.answer, 'MORE EVIDENCE NEEDED');
});

test('common evidence survives channel comparison while platform evidence remains channel-specific', () => {
    const common = {
        description: 'Bluetooth smart watch with rechargeable lithium battery. No medical claims.',
        market: 'US', origin: 'CN',
        attributes: {
            productType: 'smart_watch', bluetooth: 'yes', wifi: 'no', cellular: 'no', battery: 'yes',
            healthMonitoring: 'yes', medicalClaim: 'no', childUse: 'no', cameraMic: 'no'
        },
        documents: [], assessmentMode: 'quick', blockingQuestionKeys: [],
        evidenceAnswers: {
            fccGrant: 'yes', rfExposure: 'yes', batteryTransport: 'yes',
            amazonListingApproval: 'yes', amazonDangerousGoods: 'yes'
        }
    };
    const amazon = engine.assess({ ...common, platform: 'Amazon' });
    const tiktokMissing = engine.assess({ ...common, platform: 'TikTok Shop' });
    const tiktokReady = engine.assess({
        ...common,
        platform: 'TikTok Shop',
        evidenceAnswers: {
            ...common.evidenceAnswers,
            tiktokElectronicsQualification: 'yes', tiktokBatteryDeclaration: 'yes'
        }
    });

    assert.equal(amazon.platformGateDecision.code, 'ready');
    assert.equal(tiktokMissing.platformGateDecision.code, 'evidence_needed');
    assert.equal(tiktokReady.platformGateDecision.code, 'ready');
    assert.equal(tiktokReady.platformDecision.answer, 'READY TO LIST');
});

test('page preserves evidence selections and refreshes channel status immediately', () => {
    const source = fs.readFileSync(path.join(__dirname, '..', 'js/can-i-sell-it-page.js'), 'utf8');
    assert.match(source, /currentEvidenceAnswers\[item\.key\]\?\.value === value \? 'checked'/);
    assert.match(source, /captureVisibleEvidenceAnswers\(\);[\s\S]*previousPlatform[\s\S]*evidenceAnswers: currentEvidenceAnswers/);
    assert.match(source, /improveQuestions\.addEventListener\('change'[\s\S]*updateChannelView\(nextAssessment\)/);
    assert.match(source, /Channel evidence status/);
    assert.match(source, /sell-channel-requirement-changes/);
});

test('official evidence is attached to applicable US and EU requirements', () => {
    const us = engine.assess({
        description: 'Bluetooth earbuds with rechargeable battery',
        market: 'US',
        origin: 'CN',
        attributes: { wifi: 'no', bluetooth: 'yes', battery: 'yes', cameraMic: 'yes', wirelessCharging: 'no', noiseCancellation: 'yes' },
        documents: []
    });
    const eu = engine.assess({
        description: 'Bluetooth fitness tracker with battery and no medical claims',
        market: 'EU',
        origin: 'CN',
        attributes: { wifi: 'no', cellular: 'no', bluetooth: 'yes', battery: 'yes', healthMonitoring: 'yes', medicalClaim: 'no', childUse: 'no', gps: 'no', display: 'yes' },
        documents: []
    });
    assert.ok(us.requirements.find((item) => item.id === 'fcc').sources.some((source) => source.authority.includes('Federal Communications Commission')));
    assert.ok(eu.requirements.find((item) => item.id === 'red').sources.some((source) => source.url.includes('ec.europa.eu')));
    assert.ok(eu.requirements.find((item) => item.id === 'gpsr'));
});

test('estimates landed cost, platform fees, contribution and break-even price', () => {
    const economics = engine.estimateEconomics({
        currency: 'USD',
        quantity: 100,
        purchaseUnit: 20,
        saleUnit: 50,
        freightTotal: 200,
        otherImportTotal: 100,
        dutyRate: 10,
        importTaxRate: 0,
        platformFeeRate: 15,
        otherSellingUnit: 5
    });
    assert.equal(economics.customsValue, 2200);
    assert.equal(economics.duty, 220);
    assert.equal(economics.landedUnit, 25.2);
    assert.equal(economics.platformFeeUnit, 7.5);
    assert.equal(economics.profitUnit, 12.3);
    assert.ok(economics.breakEvenPrice > 35 && economics.breakEvenPrice < 36);
});

test('uses maintained candidate duty evidence but preserves classification warning', () => {
    const dutyRates = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'data/duty-rates.json'), 'utf8'));
    const result = engine.assess({
        description: 'Bluetooth smart watch with lithium battery and no medical claims',
        origin: 'CN',
        market: 'EU',
        platform: 'Amazon',
        dutyRates,
        attributes: {
            bluetooth: 'yes', wifi: 'no', cellular: 'yes', battery: 'yes',
            healthMonitoring: 'no', medicalClaim: 'no', childUse: 'no', cameraMic: 'no'
        },
        documents: [],
        costs: { quantity: 10, purchaseUnit: 20, saleUnit: 50, platformFeeRate: 10 }
    });
    assert.ok(result.tariffOptions.some((row) => row.hsCode === '8517.13' && row.rate !== null));
    assert.match(result.product.hsNote, /Classification depends/);
    assert.ok(result.economics);
    assert.equal(result.procurement.code, 'market_not_ready');
    assert.ok(result.contractConditions.some((line) => /exact ordered model/.test(line)));
});

test('EU battery routes from US and Vietnam require an exact TARIC choice when official rates differ', () => {
    const dutyRates = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'data/duty-rates.json'), 'utf8'));
    ['US', 'VN'].forEach((origin) => {
        const result = engine.assess({
            description: 'Lithium-ion power bank battery pack', origin, market: 'EU', platform: 'Other', dutyRates,
            attributes: { battery: 'yes', bluetooth: 'no', wifi: 'no', cellular: 'no' }, documents: []
        });
        const tariff = result.tariffOptions.find((row) => String(row.hsCode).replace(/\D/g, '').startsWith('850760'));
        assert.ok(tariff, `${origin}->EU battery route should have a tariff option`);
        assert.equal(tariff.rate, null);
        assert.equal(tariff.candidateRateConflict, true);
        assert.equal(tariff.classificationRequired, true);
        assert.ok(tariff.candidateExactLines.length > 1);
        assert.deepEqual([...new Set(tariff.candidateExactLines.map((row) => row.baseRate))].sort(), [0, 0.027]);
        assert.match(tariff.classificationReason, /different base-duty rates/i);
    });
});
