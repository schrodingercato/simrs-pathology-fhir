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

const { MOCK_LAB_ORDERS, MOCK_SPECIMENS } = require('@/lib/mock-data');
const order = MOCK_LAB_ORDERS.find((item) => item.loinc_code === '10839-9');
const specimen = MOCK_SPECIMENS.find((item) => item.order_id === order.id);
let calls = [];
globalThis.fetch = async (input, init) => {
  const url = new URL(input);
  const method = init?.method ?? 'GET';
  calls.push([url.pathname, method]);
  assert.equal(configured, true);
  assert.equal(method, 'GET');
  assert.equal(new Headers(init?.headers).get('authorization'), 'Bearer analyst-token');
  if (url.pathname === '/auth/v1/user') {
    return Response.json({ id: 'analyst', app_metadata: { lis_role: 'lab_analyst' }, aud: 'authenticated' });
  }
  assert.equal(url.pathname, '/rest/v1/lab_orders');
  return Response.json([{ ...order, specimens: [specimen] }]);
};

const validator = require('./validate/route.ts');
const ingest = require('./route.ts');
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
