'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import Image from 'next/image';
import {
  Activity,
  AlertCircle,
  CheckCircle2,
  Code2,
  Cpu,
  FileText,
  Microscope,
  Plus,
  Save,
  Trash2,
  Upload,
  Zap,
} from 'lucide-react';
import { useUserRole } from '@/components/RoleProvider';
import { isSupabaseConfigured, supabase } from '@/lib/supabase';
import { workbenchDemoSpecimens } from './SpecimenTab';
import { isEligibleSpecimen, isSignedOrder } from '@/app/api/lis/eligibility-client';
import { parseNumericInput } from '@/app/api/lis/numeric-domain';
import { cn } from '@/lib/utils';
import type {
  AbnormalFlag,
  FHIRDiagnosticReport,
  LabOrder,
  LabResult,
  OrderStatus,
  PathologyType,
  Specimen,
  SynopticPathologyData,
} from '@/types/simrs';
import {
  ABNORMAL_FLAG_BADGE,
  ABNORMAL_FLAG_LABEL,
  evaluateClinicalFlag,
  formatReferenceRange,
  IHC_PANEL_OPTIONS,
  isCriticalFlag,
  ORDER_STATUS_BADGE,
  ORDER_STATUS_LABEL,
} from './lab-helpers';

interface ResultEntryTabProps {
  orders: LabOrder[];
  results: LabResult[];
  onResultSaved: (result: LabResult, nextOrderStatus?: OrderStatus) => void;
  onNotify: (type: 'success' | 'error', message: string) => void;
}

interface SimulateResponse {
  numeric_value: number | null;
  diagnosticReport: FHIRDiagnosticReport;
}

type PathologyFilter = 'all' | PathologyType;

interface LisFeedback {
  action: 'save' | 'simulate';
  error: boolean;
  message: string;
}

interface LisResponseError {
  error?: string;
  issue?: { diagnostics?: string }[];
  stored?: boolean;
}

class LisRequestError extends Error {
  constructor(readonly status: number, message: string) {
    super(message);
  }
}

function checkLisResponse(response: Response, payload: LisResponseError, fallback: string) {
  if (response.ok) return;
  const message = payload?.error ?? payload?.issue?.[0]?.diagnostics ?? fallback;
  throw new LisRequestError(response.status, payload?.stored
    ? `Supabase menerima hasil, tetapi penyimpanan belum lengkap. ${message} Periksa status hasil sebelum mencoba kembali.`
    : message);
}

export function ResultEntryTab({
  orders,
  results,
  onResultSaved,
  onNotify,
}: ResultEntryTabProps) {
  const { currentRole, identity } = useUserRole();

  const analyticOrders = orders;
  const [specimens, setSpecimens] = useState<Specimen[] | null>(null);
  const [specimenLoadFailed, setSpecimenLoadFailed] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    fetch('/api/orders/specimens', { signal: controller.signal, cache: 'no-store' })
      .then(async (response) => {
        const json = await response.json() as { data?: Specimen[] };
        if (!response.ok || !Array.isArray(json.data)) throw new Error('Invalid specimen response');
        if (!controller.signal.aborted) setSpecimens(json.data);
      })
      .catch(() => {
        if (!controller.signal.aborted) setSpecimenLoadFailed(true);
      });
    return () => controller.abort();
  }, []);

  const specimenList = [...(specimens ?? []), ...workbenchDemoSpecimens.values()];
  const getAnalyticBlock = (order: LabOrder) => {
    if (isSignedOrder(order.status)) return 'Hasil sudah disahkan. Koreksi dilakukan oleh patolog melalui alur revisi LIS.';
    if (order.status === 'ordered' || order.status === 'rejected') return 'Terima spesimen yang layak di tab Pre-Analitik sebelum memulai analitik.';
    if (specimenLoadFailed) return 'Kelayakan spesimen gagal diperiksa. Muat ulang Workbench dan coba lagi.';
    if (!specimens) return 'Memeriksa kelayakan spesimen?';
    if (!specimenList.some((specimen) => specimen.order_id === order.id &&
      isEligibleSpecimen(specimen, order.loinc_test?.snomed_specimen_code))) {
      return 'Analitik diblokir karena belum ada spesimen layak dengan kode SNOMED CT yang sesuai.';
    }
    return null;
  };

  const [typeFilter, setTypeFilter] = useState<PathologyFilter>('all');
  const [selectedOrderId, setSelectedOrderId] = useState<string>(
    () =>
      analyticOrders.find(
        (o) =>
          o.status === 'specimen_collected' ||
          o.status === 'in_progress' ||
          o.status === 'preliminary'
      )?.id ??
      analyticOrders[0]?.id ??
      ''
  );

  const filteredOrders = useMemo(() => {
    if (typeFilter === 'all') return analyticOrders;
    return analyticOrders.filter(
      (o) => o.loinc_test?.pathology_type === typeFilter
    );
  }, [analyticOrders, typeFilter]);

  const selectedOrder = filteredOrders.find((o) => o.id === selectedOrderId) ?? null;
  const analyticBlock = selectedOrder ? getAnalyticBlock(selectedOrder) : null;
  const readOnly = Boolean(analyticBlock);
  const demoSpecimen = !isSupabaseConfigured && selectedOrder
    ? [...workbenchDemoSpecimens.values()].find((item) => item.order_id === selectedOrder.id &&
      isEligibleSpecimen(item, selectedOrder.loinc_test?.snomed_specimen_code))
    : undefined;

  const existingResult = selectedOrder
    ? results.find((r) => r.order_id === selectedOrder.id)
    : undefined;

  // State form Patologi Klinik (PK)
  const [numericInput, setNumericInput] = useState<string>(() =>
    existingResult?.numeric_value !== null &&
    existingResult?.numeric_value !== undefined
      ? String(existingResult.numeric_value)
      : ''
  );
  const numericInputRef = useRef<HTMLInputElement>(null);
  const pendingReportId = useRef<string | null>(null);
  const [numericRequired, setNumericRequired] = useState(false);
  const [simulatedReport, setSimulatedReport] =
    useState<FHIRDiagnosticReport | null>(null);
  const [showFhirPreview, setShowFhirPreview] = useState(false);

  // State form Patologi Anatomi (PA Synoptic)
  const [histologicType, setHistologicType] = useState<string>(
    () => existingResult?.synoptic_data?.histologic_type ?? ''
  );
  const [nottinghamGrade, setNottinghamGrade] = useState<string>(
    () => existingResult?.synoptic_data?.nottingham_grade ?? ''
  );
  const [tumorSizeCm, setTumorSizeCm] = useState<string>(() =>
    existingResult?.synoptic_data?.tumor_size_cm !== undefined
      ? String(existingResult.synoptic_data.tumor_size_cm)
      : ''
  );
  const [margins, setMargins] = useState<string>(
    () => existingResult?.synoptic_data?.margins ?? ''
  );
  const [lymphNodeStatus, setLymphNodeStatus] = useState<string>(
    () => existingResult?.synoptic_data?.lymph_node_status ?? ''
  );
  const [ptnmStage, setPtnmStage] = useState<string>(
    () => existingResult?.synoptic_data?.ptnm_stage ?? ''
  );
  const [bethesdaCategory, setBethesdaCategory] = useState<string>(
    () => existingResult?.synoptic_data?.bethesda_category ?? ''
  );
  const [ihcPanel, setIhcPanel] = useState<string[]>(
    () => existingResult?.synoptic_data?.ihc_panel_recommended ?? []
  );
  const [customIhcInput, setCustomIhcInput] = useState('');
  const [paResultSummary, setPaResultSummary] = useState<string>(
    () => existingResult?.result_value ?? ''
  );
  const [paAbnormalFlag, setPaAbnormalFlag] = useState<AbnormalFlag>(
    () => existingResult?.abnormal_flag ?? 'normal'
  );
  const [slideImageDataUrl, setSlideImageDataUrl] = useState<string>(
    () => existingResult?.synoptic_data?.slide_image_data_url ?? ''
  );
  const [slideCaption, setSlideCaption] = useState<string>(
    () => existingResult?.synoptic_data?.slide_caption ?? ''
  );
  const [uploadingSlide, setUploadingSlide] = useState(false);

  // Catatan Patolog (shared PK & PA)
  const [pathologistNotes, setPathologistNotes] = useState<string>(
    () => existingResult?.pathologist_notes ?? ''
  );

  const [simulating, setSimulating] = useState(false);
  const [saving, setSaving] = useState(false);
  const [startedOrders, setStartedOrders] = useState<string[]>([]);
  const [lisFeedback, setLisFeedback] = useState<LisFeedback | null>(null);
  const busy = saving || simulating || uploadingSlide;

  async function lisHeaders() {
    const headers = new Headers({ 'Content-Type': 'application/json' });
    if (isSupabaseConfigured) {
      const { data, error } = await supabase.auth.getSession();
      if (error && error.status !== 401 && error.name !== 'AuthSessionMissingError') {
        throw new LisRequestError(error.status ?? 503, 'Sesi Supabase Auth gagal diperiksa.');
      }
      if (!data.session?.access_token) throw new LisRequestError(401, 'Sesi Supabase Auth diperlukan.');
      headers.set('Authorization', 'Bearer ' + data.session.access_token);
    }
    return headers;
  }

  function reportLisFailure(action: LisFeedback['action'], error: unknown) {
    let message = action === 'save' ? 'Penyimpanan hasil gagal.' : 'Simulasi Analyzer gagal.';
    if (error instanceof LisRequestError) {
      if (error.status === 401) {
        message += ' Autentikasi Supabase diperlukan atau sesi sudah berakhir.';
      } else if (error.status === 403) {
        message += ' Akun ini tidak memiliki izin LIS untuk tindakan tersebut.';
      } else {
        message += ' ' + error.message;
      }
    } else {
      message += ' Respons LIS belum dapat dikonfirmasi.';
    }
    setLisFeedback({ action, error: true, message: message + ' Isian tetap tersedia.' });
  }

  async function saveReport(
    order: LabOrder,
    diagnosticReport: FHIRDiagnosticReport,
    fields: { numeric_value?: number; abnormal_flag: AbnormalFlag; synoptic_data?: SynopticPathologyData },
  ) {
    const headers = await lisHeaders();
    if (existingResult) headers.set('If-Match', '"' + existingResult.version + '"');
    const body = JSON.stringify({ order_id: order.id, diagnosticReport, demo_specimen: demoSpecimen, ...fields });
    if (isSupabaseConfigured && order.status === 'specimen_collected' && !startedOrders.includes(order.id)) {
      const validation = await fetch('/api/lis/fhir/validate', { method: 'POST', headers, body });
      if (!validation.ok) checkLisResponse(validation, await validation.json().catch(() => null), 'Validasi hasil LIS gagal.');
      const start = await fetch('/api/orders', {
        method: 'PATCH',
        headers,
        body: JSON.stringify({ order_id: order.id, status: 'in_progress', actor_name: identity.actorName, actor_role: currentRole }),
      });
      if (!start.ok) checkLisResponse(start, await start.json().catch(() => null), 'Gagal memulai analitik pada order.');
      setStartedOrders((previous) => [...previous, order.id]);
    }

    const response = await fetch('/api/lis/fhir', { method: 'POST', headers, body });
    if (!response.ok) checkLisResponse(response, await response.json().catch(() => null), 'LIS gagal menerima hasil.');
    const json = await response.json() as {
      data: LabResult | null;
      stored: boolean;
      order_status: OrderStatus;
      result_value: string;
      numeric_value: number | null;
      abnormal_flag: AbnormalFlag;
      synoptic_data: SynopticPathologyData | null;
    };
    if (isSupabaseConfigured && (!json.stored || !json.data)) {
      throw new LisRequestError(503, 'LIS belum mengonfirmasi penyimpanan di Supabase.');
    }
    const result: LabResult = json.data ?? {
      id: existingResult?.id ?? crypto.randomUUID(),
      order_id: order.id,
      fhir_diagnostic_report_id: diagnosticReport.id,
      result_value: json.result_value,
      numeric_value: json.numeric_value,
      abnormal_flag: json.abnormal_flag,
      synoptic_data: json.synoptic_data,
      pathologist_notes: diagnosticReport.conclusion ?? null,
      verified_by: null,
      verified_at: null,
      version: (existingResult?.version ?? 0) + 1,
    };
    onResultSaved(result, json.order_status);
    setLisFeedback({
      action: 'save',
      error: false,
      message: `Hasil ${order.order_number} ${json.stored ? 'tersimpan di Supabase melalui LIS.' : 'tercatat untuk sesi demo ini.'}`,
    });
  }


  const loadOrderIntoForm = (order: LabOrder) => {
    if (order.id === selectedOrderId) return;
    setSelectedOrderId(order.id);
    pendingReportId.current = null;
    setNumericRequired(false);
    setLisFeedback(null);
    const res = results.find((r) => r.order_id === order.id);
    setNumericInput(
      res?.numeric_value !== null && res?.numeric_value !== undefined
        ? String(res.numeric_value)
        : ''
    );
    setSimulatedReport(null);
    setShowFhirPreview(false);

    setHistologicType(res?.synoptic_data?.histologic_type ?? '');
    setNottinghamGrade(res?.synoptic_data?.nottingham_grade ?? '');
    setTumorSizeCm(
      res?.synoptic_data?.tumor_size_cm !== undefined
        ? String(res.synoptic_data.tumor_size_cm)
        : ''
    );
    setMargins(res?.synoptic_data?.margins ?? '');
    setLymphNodeStatus(res?.synoptic_data?.lymph_node_status ?? '');
    setPtnmStage(res?.synoptic_data?.ptnm_stage ?? '');
    setBethesdaCategory(res?.synoptic_data?.bethesda_category ?? '');
    setIhcPanel(res?.synoptic_data?.ihc_panel_recommended ?? []);
    setPaResultSummary(res?.result_value ?? '');
    setPaAbnormalFlag(res?.abnormal_flag ?? 'normal');
    setSlideImageDataUrl(res?.synoptic_data?.slide_image_data_url ?? '');
    setSlideCaption(res?.synoptic_data?.slide_caption ?? '');
    setPathologistNotes(res?.pathologist_notes ?? '');
  };

  const handleSlideFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      onNotify('error', 'File harus berupa gambar (.jpg, .png, atau .webp).');
      return;
    }

    setUploadingSlide(true);
    const reader = new FileReader();
    reader.onload = () => {
      const rawUrl = typeof reader.result === 'string' ? reader.result : '';
      if (!rawUrl) {
        setUploadingSlide(false);
        return;
      }
      const img = new window.Image();
      img.onload = () => {
        const maxWidth = 960;
        const scale = img.width > maxWidth ? maxWidth / img.width : 1;
        const canvas = document.createElement('canvas');
        canvas.width = Math.round(img.width * scale);
        canvas.height = Math.round(img.height * scale);
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
          const compressed = canvas.toDataURL('image/jpeg', 0.82);
          setSlideImageDataUrl(compressed);
          if (!slideCaption.trim()) {
            setSlideCaption(`Preparat unggahan (${file.name})`);
          }
          onNotify(
            'success',
            `Foto preparat "${file.name}" siap disimpan bersama laporan sinoptik PA.`
          );
        }
        setUploadingSlide(false);
      };
      img.onerror = () => {
        setUploadingSlide(false);
        onNotify('error', 'Gagal memproses gambar preparat.');
      };
      img.src = rawUrl;
    };
    reader.onerror = () => {
      setUploadingSlide(false);
      onNotify('error', 'Gagal membaca file gambar.');
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const handleFilterChange = (nextFilter: PathologyFilter) => {
    setTypeFilter(nextFilter);
    const nextList =
      nextFilter === 'all'
        ? analyticOrders
        : analyticOrders.filter(
            (o) => o.loinc_test?.pathology_type === nextFilter
          );
    if (!nextList.some((o) => o.id === selectedOrderId) && nextList[0]) {
      loadOrderIntoForm(nextList[0]);
    }
  };

  const isClinical =
    (selectedOrder?.loinc_test?.pathology_type ?? 'clinical') === 'clinical';

  const { value: parsedNumeric, error: domainError } = parseNumericInput(
    numericInput, selectedOrder?.loinc_test?.unit
  );
  const numericError = domainError ?? (numericRequired && parsedNumeric === null
    ? 'Masukkan nilai numerik hasil pemeriksaan.'
    : null);
  const liveClinicalFlag = parsedNumeric === null
    ? null
    : evaluateClinicalFlag(parsedNumeric, selectedOrder?.loinc_test);

  const handleSimulateAnalyzer = async (forceCritical = false) => {
    if (!selectedOrder || readOnly || busy) return;
    if (domainError) {
      numericInputRef.current?.focus();
      return;
    }
    setLisFeedback(null);
    setSimulating(true);
    try {
      const payload: Record<string, unknown> = {
        order_id: selectedOrder.id,
        loinc_code: selectedOrder.loinc_code,
        force_critical: forceCritical,
        demo_specimen: demoSpecimen,
      };
      if (!forceCritical && parsedNumeric !== null) {
        payload.simulated_value = parsedNumeric;
      }

      const response = await fetch('/api/lis/simulate', {
        method: 'POST',
        headers: await lisHeaders(),
        body: JSON.stringify(payload),
      });

      if (!response.ok) checkLisResponse(response, await response.json().catch(() => null), 'Simulator Analyzer gagal merespons.');
      const json = (await response.json()) as SimulateResponse;

      if (json.numeric_value !== null && json.numeric_value !== undefined) {
        setNumericInput(String(json.numeric_value));
        setNumericRequired(false);
      }
      setSimulatedReport(json.diagnosticReport);

      setLisFeedback({ action: 'simulate', error: false, message: 'Simulasi Analyzer selesai. Nilai tersedia untuk ditinjau.' });
    } catch (error) {
      reportLisFailure('simulate', error);
    } finally {
      setSimulating(false);
    }
  };

  const handleSaveClinicalResult = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedOrder || readOnly || busy) return;
    if (parsedNumeric === null || liveClinicalFlag === null) {
      setNumericRequired(true);
      numericInputRef.current?.focus();
      return;
    }

    setLisFeedback(null);
    setSaving(true);
    try {
      const unit = selectedOrder.loinc_test?.unit ?? '';
      const resultString = `${parsedNumeric} ${unit}`.trim();
      const flag = liveClinicalFlag;
      const reportId = existingResult?.fhir_diagnostic_report_id ??
        (pendingReportId.current ??= simulatedReport?.id ?? `dr-fhir-${crypto.randomUUID()}`);
      const now = new Date().toISOString();

      const diagnosticReport: FHIRDiagnosticReport = {
        resourceType: 'DiagnosticReport',
        id: reportId,
        basedOn: [
          {
            reference: `ServiceRequest/${
              selectedOrder.fhir_service_request_id ?? selectedOrder.id
            }`,
          },
        ],
        status: 'preliminary',
        category: [
          {
            coding: [
              {
                system: 'http://terminology.hl7.org/CodeSystem/v2-0074',
                code: 'LAB',
                display: 'Laboratory',
              },
            ],
          },
        ],
        code: {
          coding: [
            {
              system: 'http://loinc.org',
              code: selectedOrder.loinc_code,
              display:
                selectedOrder.loinc_test?.test_name ?? selectedOrder.loinc_code,
            },
          ],
        },
        subject: {
          reference: `Patient/${selectedOrder.patient_id}`,
          display: selectedOrder.patient?.full_name,
        },
        effectiveDateTime: now,
        issued: now,
        performer: [
          {
            reference: 'Practitioner/lab',
            display: identity.actorName,
          },
        ],
        contained: [
          {
            resourceType: 'Observation',
            id: `obs-${selectedOrder.order_number}`,
            status: 'preliminary',
            code: {
              coding: [
                {
                  system: 'http://loinc.org',
                  code: selectedOrder.loinc_code,
                  display:
                    selectedOrder.loinc_test?.test_name ??
                    selectedOrder.loinc_code,
                },
              ],
            },
            valueQuantity: {
              value: parsedNumeric,
              unit: unit || 'unit',
              system: 'http://unitsofmeasure.org',
            },
          },
        ],
        conclusion:
          pathologistNotes.trim() ||
          `${resultString} (${ABNORMAL_FLAG_LABEL[flag]})`,
      };

      await saveReport(selectedOrder, diagnosticReport, {
        numeric_value: parsedNumeric,
        abnormal_flag: flag,
      });
    } catch (error) {
      reportLisFailure('save', error);
    } finally {
      setSaving(false);
    }
  };

  const toggleIhcMarker = (marker: string) => {
    setIhcPanel((prev) =>
      prev.includes(marker)
        ? prev.filter((item) => item !== marker)
        : [...prev, marker]
    );
  };

  const addCustomIhcMarker = () => {
    const clean = customIhcInput.trim();
    if (!clean) return;
    if (!ihcPanel.includes(clean)) {
      setIhcPanel((prev) => [...prev, clean]);
    }
    setCustomIhcInput('');
  };

  const synthesizePaSummary = () => {
    const parts = [
      histologicType.trim(),
      nottinghamGrade.trim(),
      tumorSizeCm.trim() ? `ukuran ${tumorSizeCm.trim()} cm` : '',
      ptnmStage.trim(),
      bethesdaCategory.trim(),
    ].filter(Boolean);

    if (parts.length > 0) {
      setPaResultSummary(`${parts.join(' — ')} (Preliminary)`);
    }
  };

  const handleSaveAnatomicalResult = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedOrder || readOnly || busy) return;

    const synopticPayload: SynopticPathologyData = {};
    if (histologicType.trim())
      synopticPayload.histologic_type = histologicType.trim();
    if (nottinghamGrade.trim())
      synopticPayload.nottingham_grade = nottinghamGrade.trim();
    if (tumorSizeCm.trim() && !Number.isNaN(Number(tumorSizeCm))) {
      synopticPayload.tumor_size_cm = Number(tumorSizeCm);
    }
    if (margins.trim()) synopticPayload.margins = margins.trim();
    if (lymphNodeStatus.trim())
      synopticPayload.lymph_node_status = lymphNodeStatus.trim();
    if (ptnmStage.trim()) synopticPayload.ptnm_stage = ptnmStage.trim();
    if (bethesdaCategory.trim())
      synopticPayload.bethesda_category = bethesdaCategory.trim();
    if (ihcPanel.length > 0) synopticPayload.ihc_panel_recommended = ihcPanel;
    if (slideImageDataUrl) {
      synopticPayload.slide_image_data_url = slideImageDataUrl;
    }
    if (slideCaption.trim()) {
      synopticPayload.slide_caption = slideCaption.trim();
    }

    if (Object.keys(synopticPayload).length === 0 && !paResultSummary.trim()) {
      onNotify(
        'error',
        'Isi minimal Histologic Type / ringkasan hasil sinoptik PA terlebih dahulu.'
      );
      return;
    }

    const summaryValue =
      paResultSummary.trim() ||
      [
        synopticPayload.histologic_type,
        synopticPayload.nottingham_grade,
        synopticPayload.ptnm_stage,
      ]
        .filter(Boolean)
        .join(', ') ||
      'Laporan Sinoptik Patologi Anatomi';

    setLisFeedback(null);
    setSaving(true);
    try {
      const reportId = existingResult?.fhir_diagnostic_report_id ??
        (pendingReportId.current ??= `dr-pa-${crypto.randomUUID()}`);
      const now = new Date().toISOString();
      const code = { coding: [{
        system: 'http://loinc.org',
        code: selectedOrder.loinc_code,
        display: selectedOrder.loinc_test?.test_name ?? selectedOrder.loinc_code,
      }] };
      const diagnosticReport: FHIRDiagnosticReport = {
        resourceType: 'DiagnosticReport',
        id: reportId,
        status: 'preliminary',
        basedOn: [{ reference: 'ServiceRequest/' + (selectedOrder.fhir_service_request_id ?? selectedOrder.id) }],
        subject: { reference: 'Patient/' + selectedOrder.patient_id },
        category: [{ coding: [{ system: 'http://terminology.hl7.org/CodeSystem/v2-0074', code: 'PAT', display: 'Pathology' }] }],
        code,
        effectiveDateTime: now,
        issued: now,
        conclusion: pathologistNotes.trim() || undefined,
        result: [{ reference: '#result' }],
        contained: [{
          resourceType: 'Observation',
          id: 'result',
          status: 'preliminary',
          code,
          valueString: summaryValue,
        }],
      };
      await saveReport(selectedOrder, diagnosticReport, {
        abnormal_flag: paAbnormalFlag,
        synoptic_data: synopticPayload,
      });
    } catch (error) {
      reportLisFailure('save', error);
    } finally {
      setSaving(false);
    }
  };

  const requestFeedback = lisFeedback && (
    <p
      role={lisFeedback.error ? 'alert' : 'status'}
      className={cn(
        'rounded-[var(--radius-control)] border px-3 py-2.5 text-xs',
        lisFeedback.error
          ? 'border-[var(--color-rule-strong)] bg-[var(--color-paper)] text-[var(--color-ink)]'
          : 'border-[var(--color-accent-border)] bg-[var(--color-accent-soft)] text-[var(--color-accent)]'
      )}
    >
      {lisFeedback.message}
    </p>
  );
  const resultStatusLabel = !existingResult ? 'Belum ada hasil'
    : selectedOrder && isSignedOrder(selectedOrder.status) ? ORDER_STATUS_LABEL[selectedOrder.status]
    : selectedOrder?.status === 'preliminary' ? 'Preliminary, menunggu verifikasi'
    : 'Tersedia, belum disahkan';
  const criticalThreshold = liveClinicalFlag === 'critical_low'
    ? selectedOrder?.loinc_test?.critical_low
    : selectedOrder?.loinc_test?.critical_high;

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      {/* Kolom Kiri (5 cols): Daftar Order Analitik */}
      <div className="lg:col-span-5 card-elevated overflow-hidden">
        <div className="px-5 py-4 border-b border-[var(--color-rule)] space-y-3">
          <div>
            <h2 className="text-sm font-bold text-[var(--color-ink)]">
              Pilih Order Pemeriksaan ({filteredOrders.length})
            </h2>
            <p className="text-xs text-[var(--color-muted)] mt-0.5">
              Input hasil kuantitatif PK atau laporan sinoptik terstruktur PA.
            </p>
          </div>

          <div className="inline-flex rounded-[var(--radius-control)] border border-[var(--color-rule)] bg-[var(--color-paper)] p-0.5 text-xs">
            {(
              [
                { id: 'all', label: 'Semua' },
                { id: 'clinical', label: 'Patologi Klinik' },
                { id: 'anatomical', label: 'Patologi Anatomi' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                disabled={busy}
                onClick={() => handleFilterChange(tab.id)}
                className={cn(
                  'px-2.5 py-1 rounded-md font-semibold transition-colors cursor-pointer',
                  typeFilter === tab.id
                    ? 'bg-[var(--color-surface)] text-[var(--color-accent)] shadow-xs'
                    : 'text-[var(--color-muted)] hover:text-[var(--color-ink)]'
                )}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        <div className="divide-y divide-[var(--color-rule)] max-h-[640px] overflow-y-auto">
          {filteredOrders.map((order) => {
            const blocked = getAnalyticBlock(order);
            const res = results.find((r) => r.order_id === order.id);
            const isSelected = order.id === selectedOrder?.id;
            const isPA = order.loinc_test?.pathology_type === 'anatomical';

            return (
              <button
                key={order.id}
                type="button"
                disabled={busy}
                onClick={() => loadOrderIntoForm(order)}
                className={cn(
                  'w-full text-left px-5 py-3.5 space-y-1.5 transition-colors cursor-pointer',
                  isSelected
                    ? 'bg-[var(--color-accent-soft)]/70'
                    : 'hover:bg-[var(--color-paper)]'
                )}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-xs font-bold text-[var(--color-ink)]">
                    {order.order_number}
                  </span>
                  <div className="flex items-center gap-1.5">
                    <span
                      className={cn(
                        'px-2 py-0.5 rounded-[var(--radius-sm)] text-[11px] font-semibold border',
                        isPA
                          ? 'bg-violet-50 text-violet-800 border-violet-200'
                          : 'bg-sky-50 text-sky-800 border-sky-200'
                      )}
                    >
                      {isPA ? 'PA' : 'PK'}
                    </span>
                    <span
                      className={cn(
                        'px-2 py-0.5 rounded-full text-[11px] font-medium border',
                        ORDER_STATUS_BADGE[order.status]
                      )}
                    >
                      Order {ORDER_STATUS_LABEL[order.status]}
                    </span>
                  </div>
                </div>

                <p className="text-sm font-semibold text-[var(--color-ink)] truncate">
                  {order.patient?.full_name ?? 'Pasien'}{' '}
                  <span className="font-mono text-xs font-normal text-[var(--color-muted)]">
                    ({order.patient?.mrn ?? '-'})
                  </span>
                </p>

                <p className="text-xs text-[var(--color-ink-2)] truncate">
                  {order.loinc_code} — {order.loinc_test?.test_name ?? '-'}
                </p>

                <p className="text-xs font-medium text-[var(--color-ink-2)]">
                  {isSignedOrder(order.status) ? 'Hasil baca-saja' : blocked ? 'Analitik belum siap' : 'Layak analitik'}
                </p>

                {res && (
                  <div className="flex items-center justify-between gap-2 pt-0.5">
                    <span className="text-xs font-mono text-[var(--color-ink)] truncate">
                      {res.result_value}
                    </span>
                    <span
                      className={cn(
                        'px-2 py-0.5 rounded-full text-[10px] border shrink-0',
                        ABNORMAL_FLAG_BADGE[res.abnormal_flag]
                      )}
                    >
                      {ABNORMAL_FLAG_LABEL[res.abnormal_flag]}
                    </span>
                  </div>
                )}
              </button>
            );
          })}

          {filteredOrders.length === 0 && (
            <div className="px-5 py-10 text-center text-xs text-[var(--color-muted)]">
              Tidak ada order pada filter ini.
            </div>
          )}
        </div>
      </div>

      {/* Kolom Kanan (7 cols): Form Analitik PK atau PA */}
      <div className="lg:col-span-7">
        {selectedOrder && (
          <dl className="card-elevated grid grid-cols-2 gap-x-4 gap-y-3 px-4 py-3 mb-3 text-xs break-words">
            <div>
              <dt className="text-[var(--color-muted)]">Order</dt>
              <dd className="font-semibold text-[var(--color-ink)]">
                <span className="font-mono">{selectedOrder.order_number}</span>
                {' / '}{ORDER_STATUS_LABEL[selectedOrder.status === 'specimen_collected' &&
                  startedOrders.includes(selectedOrder.id) ? 'in_progress' : selectedOrder.status]}
              </dd>
            </div>
            <div>
              <dt className="text-[var(--color-muted)]">Pasien / No. RM</dt>
              <dd className="font-semibold text-[var(--color-ink)]">
                {selectedOrder.patient?.full_name ?? 'Nama belum tersedia'}
                {' / '}{selectedOrder.patient?.mrn ?? 'RM belum tersedia'}
              </dd>
            </div>
            <div>
              <dt className="text-[var(--color-muted)]">Status hasil</dt>
              <dd className="font-semibold text-[var(--color-ink)]">{resultStatusLabel}</dd>
            </div>
            <div>
              <dt className="text-[var(--color-muted)]">Tujuan penyimpanan</dt>
              <dd className="font-semibold text-[var(--color-ink)]">
                {isSupabaseConfigured ? 'Supabase melalui LIS (memerlukan sesi Auth)' : 'Sesi demo di Workbench'}
              </dd>
            </div>
          </dl>
        )}
        {analyticBlock && (
          <p role="status" className="card-elevated px-4 py-3 mb-3 text-sm text-[var(--color-ink)]">
            {analyticBlock}
          </p>
        )}
        {!selectedOrder ? (
          <div className="card-elevated p-8 text-center text-sm text-[var(--color-muted)]">
            Pilih order pemeriksaan dari daftar di sebelah kiri untuk mulai menginput hasil.
          </div>
        ) : isClinical ? (
          <form
            onSubmit={handleSaveClinicalResult}
            className="card-elevated p-6"
          >
            <fieldset disabled={readOnly || busy} className="min-w-0 space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3 border-b border-[var(--color-rule)] pb-4">
              <div>
                <div className="flex items-center gap-2">
                  <Activity className="h-4 w-4 text-[var(--color-accent)]" />
                  <h2 className="text-base font-bold text-[var(--color-ink)]">
                    Patologi Klinik (Kuantitatif &amp; LIS Analyzer)
                  </h2>
                </div>
              </div>
              <span className="px-2.5 py-1 rounded-md text-xs font-mono font-semibold bg-sky-50 text-sky-700 border border-sky-200 self-start">
                LOINC {selectedOrder.loinc_code}
              </span>
            </div>

            {/* Info Nilai Rujukan & Ambang Kritis */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 rounded-[var(--radius-control)] bg-[var(--color-paper)] border border-[var(--color-rule)] p-3.5 text-xs">
              <div>
                <span className="text-[var(--color-muted)]">Pemeriksaan</span>
                <p className="font-semibold text-[var(--color-ink)] mt-0.5">
                  {selectedOrder.loinc_test?.test_name ?? selectedOrder.loinc_code}
                </p>
              </div>
              <div>
                <span className="text-[var(--color-muted)]">Nilai Rujukan</span>
                <p className="font-mono font-semibold text-[var(--color-ink)] mt-0.5 tabular-nums">
                  {formatReferenceRange(selectedOrder.loinc_test)}
                </p>
              </div>
              <div>
                <span className="text-[var(--color-muted)]">Ambang Nilai Kritis</span>
                <p className="font-mono font-semibold text-[var(--color-critical)] mt-0.5 tabular-nums">
                  {selectedOrder.loinc_test?.critical_low !== null &&
                  selectedOrder.loinc_test?.critical_low !== undefined
                    ? `≤ ${selectedOrder.loinc_test.critical_low}`
                    : '-'}{' '}
                  /{' '}
                  {selectedOrder.loinc_test?.critical_high !== null &&
                  selectedOrder.loinc_test?.critical_high !== undefined
                    ? `≥ ${selectedOrder.loinc_test.critical_high}`
                    : '-'}{' '}
                  {selectedOrder.loinc_test?.unit ?? ''}
                </p>
              </div>
            </div>

            {/* Input Nilai Numerik + Deteksi Flag */}
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <label
                  htmlFor="pk-numeric-input"
                  className="block text-xs font-semibold text-[var(--color-ink-2)]"
                >
                  Nilai Numerik Hasil ({selectedOrder.loinc_test?.unit ?? 'unit'})
                </label>
                {liveClinicalFlag && (
                  <span className={cn('px-2.5 py-0.5 rounded-full text-[11px] border', ABNORMAL_FLAG_BADGE[liveClinicalFlag])}>
                    {ABNORMAL_FLAG_LABEL[liveClinicalFlag]}
                  </span>
                )}
              </div>

              <div className="flex flex-col sm:flex-row gap-2.5">
                <div className="relative flex-1">
                  <input
                    id="pk-numeric-input"
                    ref={numericInputRef}
                    type="text"
                    inputMode="decimal"
                    aria-invalid={Boolean(numericError)}
                    aria-describedby={numericError ? 'pk-numeric-error' : undefined}
                    value={numericInput}
                    onChange={(e) => {
                      setNumericInput(e.target.value);
                      setNumericRequired(false);
                      setSimulatedReport(null);
                    }}
                    placeholder="Masukkan angka atau jalankan simulator analyzer..."
                    className="w-full h-10 rounded-[var(--radius-control)] border border-[var(--color-rule-strong)] bg-[var(--color-surface)] px-3 pr-16 text-sm font-mono text-[var(--color-ink)]"
                  />
                  {selectedOrder.loinc_test?.unit && (
                    <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs font-mono text-[var(--color-muted)]">
                      {selectedOrder.loinc_test.unit}
                    </span>
                  )}
                </div>

                <button
                  type="button"
                  disabled={simulating}
                  onClick={() => handleSimulateAnalyzer(false)}
                  className="h-10 px-4 rounded-[var(--radius-control)] border border-[var(--color-accent-border)] bg-[var(--color-accent-soft)] hover:bg-teal-100/70 text-[var(--color-accent)] text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50 shrink-0"
                >
                  <Cpu className="h-4 w-4" />
                  {simulating ? 'Mensimulasikan...' : 'Simulasikan Alat Analyzer'}
                </button>

                <button
                  type="button"
                  disabled={simulating}
                  onClick={() => handleSimulateAnalyzer(true)}
                  className="h-10 px-3 rounded-[var(--radius-control)] border border-[var(--color-critical-rule)] bg-[var(--color-critical-soft)] hover:bg-rose-100/70 text-[var(--color-critical)] text-xs font-semibold inline-flex items-center justify-center gap-1 transition-colors cursor-pointer disabled:opacity-50 shrink-0"
                  title="Simulasikan nilai kritis otomatis"
                >
                  <Zap className="h-3.5 w-3.5" />
                  Simulasi Kritis
                </button>
              </div>
              {numericError && (
                <p id="pk-numeric-error" aria-live="polite" className="text-xs font-semibold text-[var(--color-ink)]">
                  {numericError}
                </p>
              )}
              {lisFeedback?.action === 'simulate' && requestFeedback}
            </div>

            {liveClinicalFlag && isCriticalFlag(liveClinicalFlag) && (
              <div role="alert" className="flex items-start gap-2.5 rounded-[var(--radius-control)] border border-[var(--color-critical-rule)] bg-[var(--color-critical-soft)] p-3.5 text-xs text-[var(--color-critical)]">
                <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                <div>
                  <p className="font-bold">
                    {ABNORMAL_FLAG_LABEL[liveClinicalFlag]} ({numericInput.trim()} {selectedOrder.loinc_test?.unit})
                  </p>
                  <p className="mt-0.5">
                    Ambang kritis {liveClinicalFlag === 'critical_low' ? '≤' : '≥'} {criticalThreshold} {selectedOrder.loinc_test?.unit}.
                    Setelah disimpan dan disahkan, lakukan pelaporan telepon &amp; Read-Back ke DPJP ({selectedOrder.doctor_name}).
                  </p>
                </div>
              </div>
            )}

            <div>
              <label
                htmlFor="pk-notes-input"
                className="block text-xs font-semibold text-[var(--color-ink-2)] mb-1.5"
              >
                Catatan Klinis / Interpretasi Analis &amp; Patolog
              </label>
              <textarea
                id="pk-notes-input"
                rows={3}
                value={pathologistNotes}
                onChange={(e) => setPathologistNotes(e.target.value)}
                placeholder="Catatan kualitas pemeriksaan, pengenceran, atau pesan klinis..."
                className="w-full rounded-[var(--radius-control)] border border-[var(--color-rule-strong)] bg-[var(--color-surface)] px-3 py-2 text-sm text-[var(--color-ink)]"
              />
            </div>

            {simulatedReport && (
              <div className="space-y-2">
                <button
                  type="button"
                  onClick={() => setShowFhirPreview((prev) => !prev)}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--color-accent)] cursor-pointer hover:underline"
                >
                  <Code2 className="h-3.5 w-3.5" />
                  {showFhirPreview
                    ? 'Sembunyikan Payload FHIR DiagnosticReport'
                    : 'Lihat Payload FHIR DiagnosticReport dari Analyzer'}
                </button>
                {showFhirPreview && (
                  <pre className="rounded-lg bg-slate-900 text-slate-100 p-3.5 text-[11px] font-mono overflow-x-auto max-h-56">
                    {JSON.stringify(simulatedReport, null, 2)}
                  </pre>
                )}
              </div>
            )}

            {lisFeedback?.action === 'save' && requestFeedback}
            <div className="flex justify-end pt-2 border-t border-[var(--color-rule)]">
              <button
                type="submit"
                disabled={saving}
                className="h-10 px-5 rounded-[var(--radius-control)] bg-[var(--color-accent)] hover:bg-[var(--color-accent-deep)] text-[var(--color-accent-ink)] text-sm font-semibold inline-flex items-center gap-2 transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
              >
                <Save className="h-4 w-4" />
                {saving ? 'Menyimpan...' : 'Simpan Hasil PK'}
              </button>
            </div>
            </fieldset>
          </form>
        ) : (
          <form
            onSubmit={handleSaveAnatomicalResult}
            className="card-elevated p-6"
          >
            <fieldset disabled={readOnly || busy} className="min-w-0 space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3 border-b border-[var(--color-rule)] pb-4">
              <div>
                <div className="flex items-center gap-2">
                  <Microscope className="h-4 w-4 text-[var(--color-accent)]" />
                  <h2 className="text-base font-bold text-[var(--color-ink)]">
                    Patologi Anatomi (Synoptic Report &amp; Slide H&amp;E)
                  </h2>
                </div>
              </div>
              <span className="px-2.5 py-1 rounded-md text-xs font-mono font-semibold bg-violet-50 text-violet-700 border border-violet-200 self-start">
                LOINC {selectedOrder.loinc_code}
              </span>
            </div>

            {/* Pratinjau & Unggah Foto Preparat Mikroskopis H&E */}
            <div className="space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs font-semibold text-[var(--color-ink-2)]">
                  Foto Preparat Mikroskopis (Patologi Anatomi)
                </p>
                <div className="flex items-center gap-2">
                  <label className="h-8 px-3 rounded-[var(--radius-control)] border border-[var(--color-accent-border)] bg-[var(--color-accent-soft)] text-[var(--color-accent)] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer hover:opacity-90">
                    <Upload className="h-3.5 w-3.5" />
                    <span>
                      {uploadingSlide
                        ? 'Memproses...'
                        : 'Unggah Foto Preparat'}
                    </span>
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      onChange={handleSlideFileChange}
                      className="sr-only"
                    />
                  </label>
                  {slideImageDataUrl && (
                    <button
                      type="button"
                      onClick={() => {
                        setSlideImageDataUrl('');
                        setSlideCaption('');
                      }}
                      className="h-8 px-2.5 rounded-[var(--radius-control)] border border-[var(--color-rule)] text-xs text-[var(--color-muted)] hover:text-[var(--color-critical)] inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      Pakai Contoh
                    </button>
                  )}
                </div>
              </div>

              <div className="relative h-48 w-full rounded-lg overflow-hidden border border-[var(--color-rule)] bg-[var(--color-paper)]">
                <Image
                  src={slideImageDataUrl || '/images/histopathology-breast.jpg'}
                  alt="Slide mikroskopis histopatologi biopsi jaringan pulasan H&E"
                  fill
                  unoptimized={Boolean(slideImageDataUrl.startsWith('data:'))}
                  sizes="(max-width: 1024px) 100vw, 560px"
                  className="object-cover"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 items-center">
                <input
                  type="text"
                  value={slideCaption}
                  onChange={(e) => setSlideCaption(e.target.value)}
                  placeholder="Keterangan preparat (misal: Pulasan H&E, pembesaran 200x)"
                  className="w-full h-9 rounded-[var(--radius-control)] border border-[var(--color-rule-strong)] bg-[var(--color-surface)] px-3 text-xs text-[var(--color-ink)]"
                />
                <p className="text-[11px] text-[var(--color-muted)]">
                  {slideImageDataUrl
                    ? 'Foto unggahan aktif (akan ikut tampil di Dashboard & cetak PDF).'
                    : 'Menampilkan contoh bawaan. Unggah foto mikroskop untuk menggantinya.'}
                </p>
              </div>
            </div>

            {/* Form Synoptic Report Terstruktur (JSONB synoptic_data) */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-[var(--color-ink-2)] mb-1.5">
                  Histologic Type
                </label>
                <input
                  type="text"
                  value={histologicType}
                  onChange={(e) => setHistologicType(e.target.value)}
                  placeholder="Contoh: Invasive Carcinoma of No Special Type (NST)"
                  className="w-full h-10 rounded-[var(--radius-control)] border border-[var(--color-rule-strong)] bg-[var(--color-surface)] px-3 text-sm text-[var(--color-ink)]"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[var(--color-ink-2)] mb-1.5">
                  Nottingham Grade
                </label>
                <input
                  type="text"
                  value={nottinghamGrade}
                  onChange={(e) => setNottinghamGrade(e.target.value)}
                  placeholder="Contoh: Grade 2 (Score 6/9)"
                  className="w-full h-10 rounded-[var(--radius-control)] border border-[var(--color-rule-strong)] bg-[var(--color-surface)] px-3 text-sm text-[var(--color-ink)]"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[var(--color-ink-2)] mb-1.5">
                  Tumor Size (cm)
                </label>
                <input
                  type="number"
                  step="0.1"
                  min="0"
                  value={tumorSizeCm}
                  onChange={(e) => setTumorSizeCm(e.target.value)}
                  placeholder="Contoh: 2.4"
                  className="w-full h-10 rounded-[var(--radius-control)] border border-[var(--color-rule-strong)] bg-[var(--color-surface)] px-3 text-sm font-mono text-[var(--color-ink)]"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[var(--color-ink-2)] mb-1.5">
                  Surgical Margins
                </label>
                <input
                  type="text"
                  value={margins}
                  onChange={(e) => setMargins(e.target.value)}
                  placeholder="Contoh: Negatif (jarak terdekat 3 mm)"
                  className="w-full h-10 rounded-[var(--radius-control)] border border-[var(--color-rule-strong)] bg-[var(--color-surface)] px-3 text-sm text-[var(--color-ink)]"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[var(--color-ink-2)] mb-1.5">
                  pTNM Stage
                </label>
                <input
                  type="text"
                  value={ptnmStage}
                  onChange={(e) => setPtnmStage(e.target.value)}
                  placeholder="Contoh: pT2 N0 M0"
                  className="w-full h-10 rounded-[var(--radius-control)] border border-[var(--color-rule-strong)] bg-[var(--color-surface)] px-3 text-sm font-mono text-[var(--color-ink)]"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[var(--color-ink-2)] mb-1.5">
                  Lymph Node Status
                </label>
                <input
                  type="text"
                  value={lymphNodeStatus}
                  onChange={(e) => setLymphNodeStatus(e.target.value)}
                  placeholder="Contoh: 0/12 KGB positif (pN0)"
                  className="w-full h-10 rounded-[var(--radius-control)] border border-[var(--color-rule-strong)] bg-[var(--color-surface)] px-3 text-sm text-[var(--color-ink)]"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[var(--color-ink-2)] mb-1.5">
                  Kategori Bethesda (Sitologi)
                </label>
                <input
                  type="text"
                  value={bethesdaCategory}
                  onChange={(e) => setBethesdaCategory(e.target.value)}
                  placeholder="Opsional untuk Pap Smear / FNAB"
                  className="w-full h-10 rounded-[var(--radius-control)] border border-[var(--color-rule-strong)] bg-[var(--color-surface)] px-3 text-sm text-[var(--color-ink)]"
                />
              </div>
            </div>

            {/* IHC Panel Selector */}
            <div className="space-y-2">
              <label className="block text-xs font-semibold text-[var(--color-ink-2)]">
                IHC Panel (Imunohistokimia)
              </label>
              <div className="flex flex-wrap gap-2">
                {IHC_PANEL_OPTIONS.map((marker) => {
                  const selected = ihcPanel.includes(marker);
                  return (
                    <button
                      key={marker}
                      type="button"
                      onClick={() => toggleIhcMarker(marker)}
                      className={cn(
                        'px-3 py-1 rounded-full text-xs font-semibold border transition-colors cursor-pointer',
                        selected
                          ? 'bg-[var(--color-accent)] text-white border-[var(--color-accent)]'
                          : 'bg-[var(--color-paper)] text-[var(--color-ink-2)] border-[var(--color-rule)] hover:border-[var(--color-rule-strong)]'
                      )}
                    >
                      {marker}
                    </button>
                  );
                })}
                {ihcPanel
                  .filter(
                    (m) =>
                      !(IHC_PANEL_OPTIONS as readonly string[]).includes(m)
                  )
                  .map((custom) => (
                    <button
                      key={custom}
                      type="button"
                      onClick={() => toggleIhcMarker(custom)}
                      className="px-3 py-1 rounded-full text-xs font-semibold border bg-[var(--color-accent)] text-white border-[var(--color-accent)] cursor-pointer"
                    >
                      {custom} ×
                    </button>
                  ))}
              </div>
              <div className="flex gap-2 pt-1">
                <input
                  type="text"
                  value={customIhcInput}
                  onChange={(e) => setCustomIhcInput(e.target.value)}
                  placeholder="Tambah marker IHK lain (mis. GATA3, TTF-1)..."
                  className="flex-1 h-9 rounded-[var(--radius-control)] border border-[var(--color-rule)] bg-[var(--color-surface)] px-3 text-xs text-[var(--color-ink)]"
                />
                <button
                  type="button"
                  onClick={addCustomIhcMarker}
                  className="h-9 px-3 rounded-[var(--radius-control)] border border-[var(--color-rule-strong)] bg-[var(--color-paper)] text-xs font-semibold text-[var(--color-ink-2)] inline-flex items-center gap-1 cursor-pointer hover:bg-[var(--color-paper-2)]"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Tambah
                </button>
              </div>
            </div>

            {/* Kesimpulan & Abnormal Flag */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-2 border-t border-[var(--color-rule)]">
              <div className="sm:col-span-2">
                <div className="flex items-center justify-between mb-1.5">
                  <label className="block text-xs font-semibold text-[var(--color-ink-2)]">
                    Ringkasan Diagnosis (result_value)
                  </label>
                  <button
                    type="button"
                    onClick={synthesizePaSummary}
                    className="text-[11px] font-semibold text-[var(--color-accent)] hover:underline cursor-pointer inline-flex items-center gap-1"
                  >
                    <FileText className="h-3 w-3" />
                    Susun dari Sinoptik
                  </button>
                </div>
                <input
                  type="text"
                  value={paResultSummary}
                  onChange={(e) => setPaResultSummary(e.target.value)}
                  placeholder="Ringkasan diagnosis Patologi Anatomi..."
                  className="w-full h-10 rounded-[var(--radius-control)] border border-[var(--color-rule-strong)] bg-[var(--color-surface)] px-3 text-sm text-[var(--color-ink)]"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[var(--color-ink-2)] mb-1.5">
                  Interpretasi Flag
                </label>
                <select
                  value={paAbnormalFlag}
                  onChange={(e) =>
                    setPaAbnormalFlag(e.target.value as AbnormalFlag)
                  }
                  className="w-full h-10 rounded-[var(--radius-control)] border border-[var(--color-rule-strong)] bg-[var(--color-surface)] px-3 text-sm text-[var(--color-ink)]"
                >
                  <option value="normal">Normal / Jinak</option>
                  <option value="high">Abnormal / Malignansi</option>
                  <option value="low">Borderline / Indeterminate</option>
                  <option value="critical_high">Critical Finding</option>
                </select>
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-[var(--color-ink-2)] mb-1.5">
                Catatan Mikroskopis &amp; Rekomendasi Patolog
              </label>
              <textarea
                rows={3}
                value={pathologistNotes}
                onChange={(e) => setPathologistNotes(e.target.value)}
                placeholder="Deskripsi makroskopis/mikroskopis atau rekomendasi pulasan lanjutan..."
                className="w-full rounded-[var(--radius-control)] border border-[var(--color-rule-strong)] bg-[var(--color-surface)] px-3 py-2 text-sm text-[var(--color-ink)]"
              />
            </div>

            {lisFeedback?.action === 'save' && requestFeedback}
            <div className="flex justify-end pt-2 border-t border-[var(--color-rule)]">
              <button
                type="submit"
                disabled={saving}
                className="h-10 px-5 rounded-[var(--radius-control)] bg-[var(--color-accent)] hover:bg-[var(--color-accent-deep)] text-[var(--color-accent-ink)] text-sm font-semibold inline-flex items-center gap-2 transition-colors cursor-pointer disabled:opacity-50"
              >
                <CheckCircle2 className="h-4 w-4" />
                {saving ? 'Menyimpan...' : 'Simpan Laporan Sinoptik PA'}
              </button>
            </div>
            </fieldset>
          </form>
        )}
      </div>
    </div>
  );
}
