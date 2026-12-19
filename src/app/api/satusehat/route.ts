import { NextRequest, NextResponse } from 'next/server';
import { accessLevel, canAct, resolveRequestRole } from '@/lib/access-matrix';
import { recordAuditLog } from '@/lib/audit';
import { buildSatusehatServiceRequest } from '@/lib/clinical';
import type { LabOrder, LabResult } from '@/types/simrs';
import { querySyncHistory } from './_lib/history';
import { prevalidateSatusehat } from './_lib/prevalidate';

const SATUSEHAT_AUTH_URL =
  process.env.SATUSEHAT_AUTH_URL?.trim() ||
  'https://api-satusehat-stg.dto.kemkes.go.id/oauth2/v1';
const SATUSEHAT_BASE_URL =
  process.env.SATUSEHAT_BASE_URL?.trim() ||
  'https://api-satusehat-stg.dto.kemkes.go.id/fhir-r4/v1';
const SATUSEHAT_CLIENT_ID = process.env.SATUSEHAT_CLIENT_ID?.trim() || '';
const SATUSEHAT_CLIENT_SECRET =
  process.env.SATUSEHAT_CLIENT_SECRET?.trim() || '';
const SATUSEHAT_ORG_ID =
  process.env.SATUSEHAT_ORGANIZATION_ID?.trim() || '10000004';

// ID Patient & Practitioner Sandbox resmi Kemenkes RI
const SANDBOX_PATIENT_REF = 'Patient/P02478375538';
const SANDBOX_PRACTITIONER_REF = 'Practitioner/10009880728';

/**
 * Memetakan satuan tampilan lab ke kode UCUM resmi (`http://unitsofmeasure.org`)
 * agar lolos validasi SATUSEHAT Observation RuleNumber 10012 (mis. `10^3/uL` -> `10*3/uL`).
 */
function normalizeUcumCode(rawUnit: string | null | undefined): string | null {
  if (!rawUnit) return null;
  const cleaned = rawUnit.trim().replace(/µ|μ/g, 'u');
  const map: Record<string, string> = {
    'g/dL': 'g/dL',
    '%': '%',
    'ng/mL': 'ng/mL',
    'mg/dL': 'mg/dL',
    '10^3/uL': '10*3/uL',
    '10*3/uL': '10*3/uL',
    '10^6/uL': '10*6/uL',
    '10*6/uL': '10*6/uL',
    'mmol/L': 'mmol/L',
    'U/L': 'U/L',
    'IU/L': 'IU/L',
    'pg/mL': 'pg/mL',
    'ug/L': 'ug/L',
    'mm/h': 'mm/h',
    '/uL': '/uL',
  };
  return map[cleaned] ?? null;
}

const isSatusehatLiveConfigured =
  SATUSEHAT_CLIENT_ID.length > 5 && SATUSEHAT_CLIENT_SECRET.length > 5;

export async function GET(request: NextRequest) {
  const role = resolveRequestRole(request.headers);
  return NextResponse.json({
    configured: isSatusehatLiveConfigured,
    mode: isSatusehatLiveConfigured ? 'live-sandbox' : 'simulator',
    endpoint: SATUSEHAT_BASE_URL,
    organization_id: SATUSEHAT_ORG_ID,
    access: accessLevel(role, 'fhir_satusehat'),
  });
}

interface SyncPayload {
  order?: LabOrder;
  result?: LabResult;
  actorName?: string;
  actorRole?: string;
  /** Kirim ulang walau order sudah pernah tersinkron (koreksi data). */
  force?: boolean;
}

export async function POST(request: NextRequest) {
  try {
    const body = (await request.json()) as SyncPayload;
    if (!body.order) {
      return NextResponse.json(
        { error: 'Payload `order` wajib disertakan.' },
        { status: 400 }
      );
    }

    const order = body.order;
    const labResult = body.result;
    const actorName = body.actorName ?? 'Sistem SIMRS Patologi';
    const role = resolveRequestRole(request.headers, body.actorRole);

    // Matriks akses: hanya IT RS / Interoperabilitas yang boleh mengirim.
    if (!canAct(role, 'fhir_satusehat')) {
      await recordAuditLog({
        actorName,
        actorRole: role ?? 'Tidak diketahui',
        action: 'SATUSEHAT_SYNC_DENIED',
        resourceType: 'ServiceRequest',
        resourceId: order.order_number ?? 'unknown',
        metadata: { order_number: order.order_number, reason: 'role_not_allowed' },
      });
      return NextResponse.json(
        {
          ok: false,
          error: `Peran ${role ?? '(tidak diketahui)'} tidak berhak mengirim data ke SATUSEHAT. Hubungi Unit IT RS.`,
        },
        { status: 403 }
      );
    }
    const actorRole = role as string;

    // Pra-validasi: hentikan sebelum memanggil API Kemenkes bila ada error.
    const report = prevalidateSatusehat(order, labResult);
    if (!report.ok) {
      await recordAuditLog({
        actorName,
        actorRole,
        action: 'SATUSEHAT_SYNC_REJECTED',
        resourceType: 'ServiceRequest',
        resourceId: order.order_number ?? 'unknown',
        metadata: {
          order_number: order.order_number,
          errors: report.issues.filter((i) => i.severity === 'error').map((i) => i.message),
        },
      });
      return NextResponse.json(
        {
          ok: false,
          error: 'Payload belum memenuhi profil SATUSEHAT. Perbaiki data berikut.',
          prevalidation: report,
        },
        { status: 422 }
      );
    }

    // Cegah kirim ganda: order yang sudah sukses tersinkron tidak dikirim
    // ulang kecuali diminta eksplisit (`force: true`), agar tidak muncul
    // Encounter/ServiceRequest duplikat di SATUSEHAT.
    if (!body.force && order.order_number) {
      const previous = (await querySyncHistory(order.order_number, 10)).find(
        (entry) => entry.outcome === 'success'
      );
      if (previous) {
        return NextResponse.json(
          {
            ok: false,
            duplicate: true,
            error: `Order ${order.order_number} sudah terkirim ke SATUSEHAT pada ${previous.at}. Kirim ulang hanya bila ada koreksi data.`,
            lastSync: previous,
          },
          { status: 409 }
        );
      }
    }

    const previewPayload = buildSatusehatServiceRequest(order, SATUSEHAT_ORG_ID);
    const startedAt = Date.now();

    /** Mencatat kegagalan sinkron live agar terlihat di monitoring IT RS. */
    const auditFailure = (stage: string, httpStatus: number, detail: string) =>
      recordAuditLog({
        actorName,
        actorRole,
        action: 'SATUSEHAT_SYNC_FAILED',
        resourceType: 'ServiceRequest',
        resourceId: order.order_number ?? 'unknown',
        metadata: {
          order_number: order.order_number,
          mode: 'live-sandbox',
          stage,
          http_status: httpStatus,
          detail: detail.slice(0, 500),
          duration_ms: Date.now() - startedAt,
        },
      });

    if (!isSatusehatLiveConfigured) {
      const simulatedId = `satusehat-sr-${crypto.randomUUID().slice(0, 8)}`;
      const audit = await recordAuditLog({
        actorName,
        actorRole,
        action: 'SATUSEHAT_SYNC_SIMULATED',
        resourceType: 'ServiceRequest',
        resourceId: simulatedId,
        metadata: {
          order_number: order.order_number,
          loinc_code: order.loinc_code,
          mode: 'simulator',
          http_status: 201,
          duration_ms: Date.now() - startedAt,
        },
      });

      return NextResponse.json(
        {
          ok: true,
          mode: 'simulator',
          httpStatus: 201,
          satusehatResourceId: simulatedId,
          message:
            'Payload FHIR R4 profil SATUSEHAT berhasil divalidasi (Mode Simulator).',
          payload: previewPayload,
          audit: audit.log,
        },
        { status: 201 }
      );
    }

    // 1. OAuth2 Token Live SATUSEHAT Kemenkes RI
    const tokenRes = await fetch(
      `${SATUSEHAT_AUTH_URL}/accesstoken?grant_type=client_credentials`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          client_id: SATUSEHAT_CLIENT_ID,
          client_secret: SATUSEHAT_CLIENT_SECRET,
        }),
      }
    );

    if (!tokenRes.ok) {
      await auditFailure('oauth2_token', tokenRes.status, 'Gagal memperoleh access token');
      return NextResponse.json(
        {
          ok: false,
          mode: 'live-sandbox',
          error: 'Gagal memperoleh OAuth2 access token dari SATUSEHAT Sandbox.',
          httpStatus: tokenRes.status,
        },
        { status: 502 }
      );
    }

    const tokenJson = (await tokenRes.json()) as { access_token?: string };
    const headers = {
      Authorization: `Bearer ${tokenJson.access_token ?? ''}`,
      'Content-Type': 'application/fhir+json',
    };

    // 2. Pastikan Location Fasyankes tersedia di Organization
    let locationId: string | null = null;
    const locSearchRes = await fetch(
      `${SATUSEHAT_BASE_URL}/Location?organization=${SATUSEHAT_ORG_ID}`,
      { headers }
    );
    const locSearch = (await locSearchRes.json().catch(() => ({}))) as {
      entry?: Array<{ resource?: { id?: string } }>;
    };
    locationId = locSearch.entry?.[0]?.resource?.id ?? null;

    if (!locationId) {
      const createLocRes = await fetch(`${SATUSEHAT_BASE_URL}/Location`, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          resourceType: 'Location',
          identifier: [
            {
              system: `http://sys-ids.kemkes.go.id/location/${SATUSEHAT_ORG_ID}`,
              value: 'LAB-PAT-01',
            },
          ],
          status: 'active',
          name: 'Instalasi Patologi Klinik & Anatomi',
          mode: 'instance',
          physicalType: {
            coding: [
              {
                system:
                  'http://terminology.hl7.org/CodeSystem/location-physical-type',
                code: 'ro',
                display: 'Room',
              },
            ],
          },
          managingOrganization: {
            reference: `Organization/${SATUSEHAT_ORG_ID}`,
          },
        }),
      });
      const createdLoc = (await createLocRes.json().catch(() => ({}))) as {
        id?: string;
      };
      locationId = createdLoc.id ?? null;
    }

    const nowIso = new Date().toISOString();
    const patientDisplay = order.patient?.full_name ?? 'Budi Santoso';
    const uniqueSuffix = `${Date.now()}`;

    // 3. Buat Encounter (201 Created)
    const encRes = await fetch(`${SATUSEHAT_BASE_URL}/Encounter`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        resourceType: 'Encounter',
        identifier: [
          {
            system: `http://sys-ids.kemkes.go.id/encounter/${SATUSEHAT_ORG_ID}`,
            value: `ENC-${order.order_number}-${uniqueSuffix}`,
          },
        ],
        status: 'arrived',
        class: {
          system: 'http://terminology.hl7.org/CodeSystem/v3-ActCode',
          code: 'AMB',
          display: 'ambulatory',
        },
        subject: {
          reference: SANDBOX_PATIENT_REF,
          display: patientDisplay,
        },
        participant: [
          {
            type: [
              {
                coding: [
                  {
                    system:
                      'http://terminology.hl7.org/CodeSystem/v3-ParticipationType',
                    code: 'ATND',
                    display: 'attender',
                  },
                ],
              },
            ],
            individual: {
              reference: SANDBOX_PRACTITIONER_REF,
              display: order.doctor_name,
            },
          },
        ],
        period: { start: nowIso },
        location: locationId
          ? [
              {
                location: {
                  reference: `Location/${locationId}`,
                  display: 'Instalasi Patologi Klinik & Anatomi',
                },
              },
            ]
          : undefined,
        statusHistory: [{ status: 'arrived', period: { start: nowIso } }],
        serviceProvider: { reference: `Organization/${SATUSEHAT_ORG_ID}` },
      }),
    });

    const encData = (await encRes.json().catch(() => ({}))) as {
      id?: string;
      issue?: Array<{ diagnostics?: string }>;
    };

    if (!encRes.ok || !encData.id) {
      await auditFailure(
        'encounter',
        encRes.status,
        encData.issue?.[0]?.diagnostics ?? 'Encounter ditolak'
      );
      return NextResponse.json(
        {
          ok: false,
          mode: 'live-sandbox',
          httpStatus: encRes.status,
          error:
            encData.issue?.[0]?.diagnostics ??
            'Gagal membuat Encounter di SATUSEHAT Sandbox.',
        },
        { status: 502 }
      );
    }

    // 4. Buat ServiceRequest tertaut ke Encounter (201 Created)
    const isAnatomical = order.loinc_test?.pathology_type === 'anatomical';
    const srPayload = {
      resourceType: 'ServiceRequest',
      identifier: [
        {
          system: `http://sys-ids.kemkes.go.id/servicerequest/${SATUSEHAT_ORG_ID}`,
          value: `${order.order_number}-${uniqueSuffix}`,
        },
      ],
      status: 'active',
      intent: 'original-order',
      priority: order.priority,
      category: [
        {
          coding: [
            {
              system: 'http://snomed.info/sct',
              code: isAnatomical ? '394595002' : '108252007',
              display: isAnatomical
                ? 'Anatomic pathology'
                : 'Laboratory procedure',
            },
          ],
        },
      ],
      code: {
        coding: [
          {
            system: 'http://loinc.org',
            code: order.loinc_code,
            display: order.loinc_test?.test_name ?? order.loinc_code,
          },
        ],
        text: order.loinc_test?.test_name ?? order.loinc_code,
      },
      subject: {
        reference: SANDBOX_PATIENT_REF,
        display: patientDisplay,
      },
      encounter: { reference: `Encounter/${encData.id}` },
      occurrenceDateTime: nowIso,
      authoredOn: nowIso,
      requester: {
        reference: SANDBOX_PRACTITIONER_REF,
        display: order.doctor_name,
      },
      performer: [
        {
          reference: SANDBOX_PRACTITIONER_REF,
          display: 'dr. Maya Indriani, Sp.PK',
        },
      ],
    };

    const srRes = await fetch(`${SATUSEHAT_BASE_URL}/ServiceRequest`, {
      method: 'POST',
      headers,
      body: JSON.stringify(srPayload),
    });

    const srData = (await srRes.json().catch(() => ({}))) as {
      id?: string;
      issue?: Array<{ diagnostics?: string }>;
    };

    // 5. Kirim Observation (201 Created) jika ada hasil lab
    let observationId: string | null = null;
    if (srRes.ok && srData.id) {
      const obsPayload: Record<string, unknown> = {
        resourceType: 'Observation',
        status: 'final',
        category: [
          {
            coding: [
              {
                system:
                  'http://terminology.hl7.org/CodeSystem/observation-category',
                code: 'laboratory',
                display: 'Laboratory',
              },
            ],
          },
        ],
        code: {
          coding: [
            {
              system: 'http://loinc.org',
              code: order.loinc_code,
              display: order.loinc_test?.test_name ?? order.loinc_code,
            },
          ],
        },
        subject: {
          reference: SANDBOX_PATIENT_REF,
          display: patientDisplay,
        },
        encounter: { reference: `Encounter/${encData.id}` },
        effectiveDateTime: nowIso,
        issued: nowIso,
        performer: [
          {
            reference: SANDBOX_PRACTITIONER_REF,
            display: labResult?.verified_by ?? 'dr. Maya Indriani, Sp.PK',
          },
        ],
        basedOn: [{ reference: `ServiceRequest/${srData.id}` }],
      };

      const ucumCode = normalizeUcumCode(order.loinc_test?.unit);
      if (typeof labResult?.numeric_value === 'number' && ucumCode) {
        obsPayload.valueQuantity = {
          value: labResult.numeric_value,
          unit: order.loinc_test?.unit ?? ucumCode,
          system: 'http://unitsofmeasure.org',
          code: ucumCode,
        };
      } else {
        obsPayload.valueString =
          labResult?.result_value ??
          `Order ${order.order_number} terdaftar di Instalasi Patologi`;
      }

      const obsRes = await fetch(`${SATUSEHAT_BASE_URL}/Observation`, {
        method: 'POST',
        headers,
        body: JSON.stringify(obsPayload),
      });
      const obsData = (await obsRes.json().catch(() => ({}))) as {
        id?: string;
      };
      if (obsRes.ok && obsData.id) {
        observationId = obsData.id;
      }
    }

    const resourceId = srData.id ?? encData.id;
    const summaryMessage = srRes.ok
      ? `Berhasil HTTP 201 Created di SATUSEHAT Sandbox — Encounter: ${encData.id}, ServiceRequest: ${srData.id}${observationId ? `, Observation: ${observationId}` : ''}.`
      : `Encounter (${encData.id}) berhasil dibuat, namun ServiceRequest mengembalikan HTTP ${srRes.status}: ${srData.issue?.[0]?.diagnostics ?? 'validasi FHIR'}.`;

    const audit = await recordAuditLog({
      actorName,
      actorRole,
      action: srRes.ok ? 'SATUSEHAT_SYNC_LIVE' : 'SATUSEHAT_ENCOUNTER_CREATED',
      resourceType: 'ServiceRequest',
      resourceId,
      metadata: {
        order_number: order.order_number,
        encounter_id: encData.id,
        service_request_id: srData.id ?? null,
        observation_id: observationId,
        http_status: srRes.status,
        mode: 'live-sandbox',
        duration_ms: Date.now() - startedAt,
      },
    });

    return NextResponse.json(
      {
        ok: srRes.ok,
        mode: 'live-sandbox',
        httpStatus: srRes.status,
        satusehatResourceId: resourceId,
        encounterId: encData.id,
        serviceRequestId: srData.id ?? null,
        observationId,
        message: summaryMessage,
        payload: srPayload,
        audit: audit.log,
      },
      { status: srRes.ok ? 201 : 502 }
    );
  } catch (err) {
    const message = err instanceof Error ? err.message : 'SATUSEHAT sync error';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
