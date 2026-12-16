/* eslint-disable @typescript-eslint/no-require-imports -- Load route TypeScript through the CommonJS test hook. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { registerHooks } = require('node:module');
const { test } = require('node:test');
const ts = require('typescript');
const { NextRequest } = require('next/server');

const configured = process.argv.includes('--configured');
delete process.env.NEXT_PUBLIC_SUPABASE_URL;
delete process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
if (configured) {
  process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://test.invalid';
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'synthetic-anon-key-for-tests';
}
registerHooks({
  resolve(specifier, context, next) {
    return next(specifier.startsWith('@/') ? path.resolve('src', specifier.slice(2)) : specifier, context);
  },
});
require.extensions['.ts'] = (module, filename) => module._compile(ts.transpileModule(
  fs.readFileSync(filename, 'utf8'),
  { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } },
).outputText, filename);

const { MOCK_LAB_ORDERS, MOCK_LAB_RESULTS, MOCK_SPECIMENS } = require('@/lib/mock-data');
const order = MOCK_LAB_ORDERS.find((item) => item.loinc_code === '10839-9');
const specimen = MOCK_SPECIMENS.find((item) => item.order_id === order.id);
let calls = [];
let snapshot;
globalThis.fetch = async (input, init) => {
  const url = new URL(input);
  const method = init?.method ?? 'GET';
  calls.push([url.pathname, method]);
  assert.equal(configured, true);
  assert.equal(method, 'GET');
  const authorization = new Headers(init?.headers).get('authorization');
  if (url.pathname === '/auth/v1/user') {
    if (authorization === 'Bearer integration-token') {
      return Response.json({ id: 'integration', app_metadata: { lis_role: 'lis_integration' }, aud: 'authenticated' });
    }
    assert.equal(authorization, 'Bearer analyst-token');
    return Response.json({ id: 'analyst', app_metadata: { lis_role: 'lab_analyst' }, aud: 'authenticated' });
  }
  assert.equal(authorization, 'Bearer analyst-token');
  assert.equal(url.pathname, '/rest/v1/lab_orders');
  if (url.searchParams.get('lab_results.limit') === '101') {
    assert.equal(url.searchParams.get('select'), 'id,status,lab_results(id,fhir_diagnostic_report_id,version,verified_by,verified_at)');
    assert.equal(url.searchParams.get('order'), 'id.asc');
    const after = url.searchParams.get('id')?.slice(3);
    return Response.json(reconciliationFixtures.filter(({ id }) => !after || id > after)
      .slice(0, Number(url.searchParams.get('limit'))));
  }
  if (url.searchParams.has('lab_results.limit')) {
    assert.equal(url.searchParams.get('lab_results.limit'), '2');
    assert.match(url.searchParams.get('select'), /lab_results\(\*\)/);
    return Response.json(snapshot ? [snapshot] : []);
  }
  return Response.json([{ ...order, specimens: [specimen] }]);
};

const validator = require('./validate/route.ts');
const ingest = require('./route.ts');
const exporter = require('./export/route.ts');
const reconciliation = require('../reconciliation/route.ts');
const { reconcileOrder } = require('../reconciliation/check.ts');
const { reconciliationFixtures } = require('../reconciliation/fixtures.ts');
const url = 'http://localhost/api/lis/fhir/validate';
const code = { coding: [{ system: 'http://loinc.org', code: order.loinc_code }] };
const fixture = {
  resourceType: 'DiagnosticReport', id: 'prevalidation-fixture', status: 'preliminary', code,
  subject: { reference: 'Patient/' + order.patient_id },
  basedOn: [{ reference: 'ServiceRequest/' + order.fhir_service_request_id }],
  contained: [{
    resourceType: 'Observation', id: 'result', status: 'preliminary', code,
    valueQuantity: { value: 0.02, unit: 'ng/mL', system: 'http://unitsofmeasure.org' },
  }],
};
function request(body, token = configured ? 'analyst-token' : '') {
  return new NextRequest(url, {
    method: 'POST', body: JSON.stringify(body),
    headers: { 'Content-Type': 'application/json', ...(token && { Authorization: 'Bearer ' + token }) },
  });
}
async function check(body, status, expression) {
  const response = await validator.POST(request(body));
  assert.equal(response.status, status);
  assert.equal(response.headers.get('content-type'), 'application/fhir+json');
  const outcome = await response.json();
  assert.equal(outcome.resourceType, 'OperationOutcome');
  assert.equal(outcome.issue[0].severity, status === 200 ? 'information' : 'error');
  assert.ok(outcome.issue[0].code && outcome.issue[0].diagnostics);
  if (expression) assert.deepEqual(outcome.issue[0].expression, [expression]);
}

test('accepts raw FHIR and the Workbench envelope without storage or audit', async () => {
  calls = [];
  await check(fixture, 200);
  await check({ order_id: order.id, diagnosticReport: fixture, numeric_value: 0.02, abnormal_flag: 'normal' }, 200);
  assert.equal(calls.length, configured ? 4 : 0);
});

test('rejects malformed JSON and missing mandatory fields', async () => {
  const bad = await validator.POST(new NextRequest(url, {
    method: 'POST', body: '{', headers: configured ? { Authorization: 'Bearer analyst-token' } : {},
  }));
  assert.equal(bad.status, 400);
  await check({ ...fixture, status: undefined }, 422, 'DiagnosticReport.status');
  await check({ ...fixture, code: undefined }, 422, 'DiagnosticReport.code');
  await check({ ...fixture, subject: undefined }, 422, 'DiagnosticReport.subject');
});

test('rejects mismatched order, specimen and SNOMED CT', async () => {
  await check({ order_id: order.id, diagnosticReport: { ...fixture, basedOn: [{ reference: 'ServiceRequest/other' }] } },
    409, 'diagnosticReport.basedOn');
  await check({ ...fixture, specimen: [{ reference: 'Specimen/other' }] }, 409, 'DiagnosticReport.specimen[0].reference');
  await check({ ...fixture, specimen: [{ reference: 'Specimen/' + specimen.id }] }, 200);
  const observation = { ...fixture.contained[0], specimen: { reference: 'Specimen/other' } };
  await check({ ...fixture, contained: [observation] }, 409, 'DiagnosticReport.contained[0].specimen.reference');
  const contained = [...fixture.contained, {
    resourceType: 'Specimen', id: specimen.id, type: { coding: [{ system: 'http://snomed.info/sct', code: 'wrong' }] },
  }];
  await check({ ...fixture, result: [{ reference: '#result' }], specimen: [{ reference: '#' + specimen.id }], contained },
    422, 'DiagnosticReport.contained[1].type.coding');
});

test('rejects unresolved Observation and incompatible UCUM in both routes', async () => {
  await check({ ...fixture, result: [{ reference: '#missing' }] }, 422, 'DiagnosticReport.result');
  const payload = structuredClone(fixture);
  payload.contained[0].valueQuantity.unit = 'mg/dL';
  await check(payload, 422, 'DiagnosticReport.contained[0].valueQuantity');
  const response = await ingest.POST(request(payload));
  assert.equal(response.status, 422);
  assert.equal(typeof (await response.json()).error, 'string');
  if (!configured) {
    const accepted = await ingest.POST(request(fixture));
    assert.equal(accepted.status, 201);
    assert.equal((await accepted.json()).stored, false);
  }
});

test('rejects unauthenticated configured access before order lookup', { skip: !configured }, async () => {
  calls = [];
  const response = await validator.POST(request(fixture, ''));
  assert.equal(response.status, 401);
  assert.equal((await response.json()).issue[0].code, 'login');
  assert.deepEqual(calls, []);
});

const exportResult = (id = order.id, token = configured ? 'analyst-token' : '') =>
  exporter.GET(new NextRequest('http://localhost/api/lis/fhir/export?order_id=' + id, {
    headers: token ? { Authorization: 'Bearer ' + token } : {},
  }));

test('exports final PK with stable identities and only stored clinical details', async () => {
  const result = MOCK_LAB_RESULTS.find((item) => item.order_id === order.id);
  snapshot = { ...order, lab_results: [result] };
  calls = [];
  const response = await exportResult();
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('content-type'), 'application/fhir+json');
  assert.equal(response.headers.get('x-lis-result-version'), String(result.version));
  const report = await response.json();
  const observation = report.contained[0];
  assert.equal(report.id, result.id);
  assert.equal(report.status, 'final');
  assert.equal(report.basedOn[0].reference, 'ServiceRequest/' + order.fhir_service_request_id);
  assert.equal(report.subject.reference, 'Patient/' + order.patient_id);
  assert.equal(report.result[0].reference, '#' + observation.id);
  assert.equal(observation.valueQuantity.code, 'ng/mL');
  assert.equal(observation.interpretation[0].coding[0].code, 'HH');
  assert.equal(report.issued, undefined);
  assert.equal(report.specimen, undefined);
  assert.equal(observation.specimen, undefined);
  assert.equal((await (await exportResult()).json()).id, report.id);
  assert.equal(calls.length, configured ? 4 : 0);
});

test('exports amended PA components using local codes and UCUM', { skip: !configured }, async () => {
  const paOrder = MOCK_LAB_ORDERS.find((item) => item.loinc_code !== order.loinc_code && item.loinc_test.pathology_type === 'anatomical');
  const result = MOCK_LAB_RESULTS.find((item) => item.order_id === paOrder.id);
  snapshot = { ...paOrder, status: 'amended', lab_results: [{
    ...result, verified_by: 'demo-pathologist', verified_at: new Date(0).toISOString(), version: 2,
  }] };
  const response = await exportResult(paOrder.id);
  assert.equal(response.status, 200);
  const report = await response.json();
  assert.equal(report.status, 'amended');
  assert.equal(report.contained[0].status, 'amended');
  const components = report.contained[0].component;
  assert.equal(components.find((item) => item.code.coding[0].code === 'tumor_size_cm').valueQuantity.code, 'cm');
  assert.equal(components.filter((item) => item.code.coding[0].code === 'ihc_panel_recommended').length, 4);
});

test('blocks unfinished, unknown, unverified or ambiguous results', async () => {
  const result = MOCK_LAB_RESULTS.find((item) => item.order_id === order.id);
  if (configured) {
    snapshot = { ...order, lab_results: [result, { ...result, version: result.version + 1 }] };
    const conflict = await exportResult();
    assert.equal(conflict.status, 409);
    assert.equal((await conflict.json()).issue[0].code, 'conflict');
    snapshot = { ...order, lab_results: [{ ...result, verified_at: null }] };
    assert.equal((await exportResult()).status, 409);
    snapshot = { ...order, lab_results: [{ ...result, result_value: '1.85 mg/dL' }] };
    assert.equal((await exportResult()).status, 422);
    snapshot = { ...order, status: 'preliminary', lab_results: [result] };
    assert.equal((await exportResult()).status, 409);
    snapshot = undefined;
  } else {
    const pending = MOCK_LAB_ORDERS.find((item) => item.status === 'in_progress');
    assert.equal((await exportResult(pending.id)).status, 409);
  }
  assert.equal((await exportResult('00000000-0000-4000-8000-000000000000')).status, 404);
});

test('blocks unauthenticated export before database lookup', { skip: !configured }, async () => {
  calls = [];
  const response = await exportResult(order.id, '');
  assert.equal(response.status, 401);
  assert.equal((await response.json()).resourceType, 'OperationOutcome');
  assert.deepEqual(calls, []);
});

const reconcile = (query = '', token = configured ? 'analyst-token' : '') =>
  reconciliation.GET(new NextRequest('http://localhost/api/lis/reconciliation?' + query, {
    headers: token ? { Authorization: 'Bearer ' + token } : {},
  }));

test('paginates scanned orders and returns only findings', async () => {
  const first = await reconcile('limit=1');
  assert.equal(first.status, 200);
  assert.equal(first.headers.get('cache-control'), 'no-store');
  const clean = await first.json();
  assert.equal(clean.scanned_orders, 1);
  assert.deepEqual(clean.findings, []);
  assert.equal(clean.next_cursor, reconciliationFixtures[0].id);
  const response = await reconcile('limit=5&cursor=' + clean.next_cursor);
  assert.equal(response.status, 200);
  const last = await response.json();
  assert.equal(last.next_cursor, null);
  assert.deepEqual(last.findings.map(({ issues }) => issues[0]), [
    'missing_result', 'duplicate_active_results', 'verified_result_on_unfinalized_order', 'incomplete_verification',
  ]);
  assert.ok(last.findings.every((item) => Object.keys(item).length === 3));
  assert.equal((await reconcile('limit=51')).status, 400);
  assert.equal((await reconcile('cursor=invalid')).status, 400);
});

test('distinguishes amendment history, ambiguous lineage and active version ties', () => {
  const amended = reconciliationFixtures.find((item) => item.status === 'amended');
  const [old, latest] = amended.lab_results;
  assert.deepEqual(reconcileOrder(amended), []);
  assert.deepEqual(reconcileOrder({ ...amended, lab_results: [latest, old] }), []);
  assert.deepEqual(reconcileOrder({ ...amended, lab_results: [latest, { ...old, version: latest.version }] }),
    ['duplicate_active_results']);
  assert.deepEqual(reconcileOrder({ ...amended, lab_results: [latest, { ...old, fhir_diagnostic_report_id: null }] }),
    ['ambiguous_result_lineage']);
  assert.deepEqual(reconcileOrder({ ...amended, lab_results: [
    latest, { ...old, fhir_diagnostic_report_id: 'another-report', version: latest.version },
  ] }), ['ambiguous_result_lineage']);
  assert.deepEqual(reconcileOrder({ ...amended, lab_results: Array(101).fill(latest) }),
    ['result_history_limit_exceeded']);
});

test('rejects reconciliation without an operational role before PostgREST', { skip: !configured }, async () => {
  calls = [];
  assert.equal((await reconcile('', '')).status, 401);
  assert.deepEqual(calls, []);
  assert.equal((await reconcile('', 'integration-token')).status, 403);
  assert.deepEqual(calls, [['/auth/v1/user', 'GET']]);
});
