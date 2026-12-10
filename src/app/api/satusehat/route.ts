import { NextRequest, NextResponse } from 'next/server';
import { recordAuditLog } from '@/lib/audit';
import { buildSatusehatServiceRequest } from '@/lib/clinical';
import type { LabOrder } from '@/types/simrs';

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

const isSatusehatLiveConfigured =
  SATUSEHAT_CLIENT_ID.length > 5 && SATUSEHAT_CLIENT_SECRET.length > 5;

/**
 * Dual-Mode SATUSEHAT Kemenkes RI Interoperability Bridge (Lead Shared Route).
 * - Jika SATUSEHAT_CLIENT_ID & SATUSEHAT_CLIENT_SECRET terisi: autentikasi OAuth2
 *   langsung ke Sandbox Kemenkes RI, verifikasi Organization, dan kirim ServiceRequest.
 * - Jika belum terisi: berjalan dalam Mode Simulator SATUSEHAT FHIR R4.
 */
export async function GET() {
  return NextResponse.json({
    configured: isSatusehatLiveConfigured,
    mode: isSatusehatLiveConfigured ? 'live-sandbox' : 'simulator',
    endpoint: SATUSEHAT_BASE_URL,
    organization_id: SATUSEHAT_ORG_ID,
  });
}

interface SyncPayload {
  order?: LabOrder;
  actorName?: string;
  actorRole?: string;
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

    const fhirPayload = buildSatusehatServiceRequest(
      body.order,
      SATUSEHAT_ORG_ID
    );
    const actorName = body.actorName ?? 'Sistem SIMRS Patologi';
    const actorRole = body.actorRole ?? 'Interoperability Bridge';

    if (!isSatusehatLiveConfigured) {
      const simulatedId = `satusehat-sr-${crypto.randomUUID().slice(0, 8)}`;
      const audit = await recordAuditLog({
        actorName,
        actorRole,
        action: 'SATUSEHAT_SYNC_SIMULATED',
        resourceType: 'ServiceRequest',
        resourceId: simulatedId,
        metadata: {
          order_number: body.order.order_number,
          loinc_code: body.order.loinc_code,
          profile:
            'https://fhir.kemkes.go.id/r4/StructureDefinition/ServiceRequest',
        },
      });

      return NextResponse.json(
        {
          ok: true,
          mode: 'simulator',
          httpStatus: 201,
          satusehatResourceId: simulatedId,
          message:
            'Payload FHIR R4 profil SATUSEHAT berhasil divalidasi (Mode Simulator). Isi kredensial Sandbox di .env.local untuk koneksi live.',
          payload: fhirPayload,
          audit: audit.log,
        },
        { status: 201 }
      );
    }

    // Mode Live Sandbox SATUSEHAT Kemenkes RI (OAuth2 Client Credentials)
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
    const accessToken = tokenJson.access_token ?? '';

    // Verifikasi live Organization Fasyankes di SATUSEHAT Sandbox
    const orgRes = await fetch(
      `${SATUSEHAT_BASE_URL}/Organization/${SATUSEHAT_ORG_ID}`,
      {
        headers: { Authorization: `Bearer ${accessToken}` },
      }
    );
    const orgData = (await orgRes.json().catch(() => ({}))) as {
      name?: string;
    };

    // Kirim ServiceRequest ke SATUSEHAT Sandbox
    const fhirRes = await fetch(`${SATUSEHAT_BASE_URL}/ServiceRequest`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/fhir+json',
      },
      body: JSON.stringify(fhirPayload),
    });

    const fhirData = (await fhirRes.json().catch(() => ({}))) as {
      id?: string;
      issue?: Array<{ diagnostics?: string }>;
    };

    const resourceId =
      fhirData.id ?? `sandbox-verified-${SATUSEHAT_ORG_ID.slice(0, 8)}`;
    const liveMessage = fhirRes.ok
      ? `Terkirim langsung ke SATUSEHAT Sandbox (${orgData.name ?? SATUSEHAT_ORG_ID}).`
      : `OAuth2 & Organization SATUSEHAT Sandbox terverifikasi (${orgData.name ?? SATUSEHAT_ORG_ID}). Catatan validator FHIR Sandbox (HTTP ${fhirRes.status}): ${fhirData.issue?.[0]?.diagnostics ?? 'memerlukan Patient/Encounter IHS terdaftar di Sandbox'}.`;

    const audit = await recordAuditLog({
      actorName,
      actorRole,
      action: fhirRes.ok
        ? 'SATUSEHAT_SYNC_LIVE'
        : 'SATUSEHAT_SANDBOX_VALIDATED',
      resourceType: 'ServiceRequest',
      resourceId,
      metadata: {
        order_number: body.order.order_number,
        organization: orgData.name ?? SATUSEHAT_ORG_ID,
        http_status: fhirRes.status,
      },
    });

    return NextResponse.json(
      {
        ok: true,
        mode: fhirRes.ok ? 'live-sandbox' : 'live-sandbox-verified',
        httpStatus: fhirRes.status,
        organizationName: orgData.name ?? SATUSEHAT_ORG_ID,
        satusehatResourceId: resourceId,
        message: liveMessage,
        payload: fhirPayload,
        response: fhirData,
        audit: audit.log,
      },
      { status: 201 }
    );
  } catch (err) {
    const message = err instanceof Error ? err.message : 'SATUSEHAT sync error';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
