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
} from 'lucide-react';
import { useUserRole } from '@/components/RoleProvider';
import { ROLE_HEADER } from '@/lib/access-matrix';
import { isSupabaseConfigured, supabase } from '@/lib/supabase';
import { clearAnalyticOrder, getPendingAnalyticOrder, workbenchDemoSpecimens } from './SpecimenTab';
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
  qc_status?: 'passed';
}

type AnalyzerResult = SimulateResponse & { numeric_value: number };
type ResultSource = 'analyzer' | 'manual';

type PathologyFilter = 'all' | PathologyType;

interface LisFeedback {
  action: 'save' | 'fetch';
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

const SLIDE_FORMATS = ['image/jpeg', 'image/png', 'image/webp'];
const SLIDE_MAX_BYTES = 5 * 1024 * 1024;

function resultDraftFrom(result?: LabResult) {
  const synoptic = result?.synoptic_data;
  const resultSource: ResultSource = result?.numeric_value == null ? 'analyzer' : 'manual';
  return {
    resultSource,
    analyzerResult: null as AnalyzerResult | null,
    numericInput: result?.numeric_value != null ? String(result.numeric_value) : '',
    histologicType: synoptic?.histologic_type ?? '',
    nottinghamGrade: synoptic?.nottingham_grade ?? '',
    tumorSizeCm: synoptic?.tumor_size_cm != null ? String(synoptic.tumor_size_cm) : '',
    margins: synoptic?.margins ?? '',
    lymphNodeStatus: synoptic?.lymph_node_status ?? '',
    ptnmStage: synoptic?.ptnm_stage ?? '',
    bethesdaCategory: synoptic?.bethesda_category ?? '',
    ihcPanel: synoptic?.ihc_panel_recommended ?? [],
    customIhcInput: '',
    paResultSummary: result?.result_value ?? '',
    paAbnormalFlag: result?.abnormal_flag ?? 'normal',
    slideImageDataUrl: synoptic?.slide_image_data_url ?? '',
    slideCaption: synoptic?.slide_caption ?? '',
    pathologistNotes: result?.pathologist_notes ?? '',
  };
}

type ResultDraft = ReturnType<typeof resultDraftFrom>;
const resultDrafts = new Map<string, ResultDraft>();
const lastAnalyticOrders = new Map<string, string>();

function confirmDraftUnload(event: BeforeUnloadEvent) {
  event.preventDefault();
  event.returnValue = '';
}

function updateDraftCache(key: string, draft: ResultDraft | undefined) {
  if (draft) resultDrafts.set(key, draft);
  else resultDrafts.delete(key);

  if (resultDrafts.size) window.addEventListener('beforeunload', confirmDraftUnload);
  else window.removeEventListener('beforeunload', confirmDraftUnload);
}

export function ResultEntryTab({
  orders,
  results,
  onResultSaved,
  onNotify,
}: ResultEntryTabProps) {
  const { currentRole, identity, accountEmail, mode } = useUserRole();
  const draftOwner = JSON.stringify([mode, accountEmail ?? identity.actorName, currentRole]);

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

  const [entryContext] = useState(() => getPendingAnalyticOrder(orders));
  const orderContextRef = useRef<HTMLHeadingElement>(null);
  const focusOrderContext = useRef(false);
  useEffect(() => {
    if (!entryContext) return;
    clearAnalyticOrder();
    orderContextRef.current?.focus();
  }, [entryContext]);

  const [typeFilter, setTypeFilter] = useState<PathologyFilter>('all');
  const [selectedOrderId, setSelectedOrderId] = useState<string>(
    () =>
      entryContext ?? analyticOrders.find((order) => order.id === lastAnalyticOrders.get(draftOwner))?.id ??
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
  useEffect(() => {
    if (selectedOrderId) lastAnalyticOrders.set(draftOwner, selectedOrderId);
    if (focusOrderContext.current) {
      focusOrderContext.current = false;
      orderContextRef.current?.focus();
    }
  }, [draftOwner, selectedOrderId]);
  const analyticBlock = selectedOrder ? getAnalyticBlock(selectedOrder) : null;
  const readOnly = Boolean(analyticBlock);
  const demoSpecimen = !isSupabaseConfigured && selectedOrder
    ? [...workbenchDemoSpecimens.values()].find((item) => item.order_id === selectedOrder.id &&
      isEligibleSpecimen(item, selectedOrder.loinc_test?.snomed_specimen_code))
    : undefined;

  const existingResult = selectedOrder
    ? results.find((r) => r.order_id === selectedOrder.id)
    : undefined;

  const draftKey = selectedOrder ? draftOwner + selectedOrder.id : null;
  const [draftBaseline, setDraftBaseline] = useState(() => resultDraftFrom(existingResult));
  const [draft, setDraft] = useState(() =>
    (draftKey && selectedOrder && !isSignedOrder(selectedOrder.status) ? resultDrafts.get(draftKey) : undefined) ?? draftBaseline
  );
  const {
    resultSource, analyzerResult, numericInput, histologicType, nottinghamGrade, tumorSizeCm, margins,
    lymphNodeStatus, ptnmStage, bethesdaCategory, ihcPanel, customIhcInput,
    paResultSummary, paAbnormalFlag, slideImageDataUrl, slideCaption, pathologistNotes,
  } = draft;
  const hasDraft = (Object.keys(draft) as Array<keyof ResultDraft>).some((key) =>
    key === 'ihcPanel'
      ? JSON.stringify(draft.ihcPanel) !== JSON.stringify(draftBaseline.ihcPanel)
      : draft[key] !== draftBaseline[key]
  );
  useEffect(() => {
    if (draftKey) updateDraftCache(draftKey, hasDraft ? draft : undefined);
  }, [draftKey, hasDraft, draft]);

  function updateDraft<K extends keyof ResultDraft>(field: K, value: ResultDraft[K]) {
    setDraft((previous) => ({ ...previous, [field]: value }));
  }

  const numericInputRef = useRef<HTMLInputElement>(null);
  const fetchAnalyzerRef = useRef<HTMLButtonElement>(null);
  const pendingReportId = useRef<string | null>(null);
  const [numericRequired, setNumericRequired] = useState(false);
  const [showFhirPreview, setShowFhirPreview] = useState(false);
  const [uploadingSlide, setUploadingSlide] = useState(false);
  const [slideFeedback, setSlideFeedback] = useState<{ error: boolean; message: string } | null>(null);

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
      if (data.session?.access_token) {
        headers.set('Authorization', 'Bearer ' + data.session.access_token);
      } else {
        // Login simulasi tanpa Supabase Auth: LIS memakai peran aktif.
        headers.set(ROLE_HEADER, encodeURIComponent(currentRole));
        headers.set('x-simrs-actor', encodeURIComponent(identity.actorName));
      }
    }
    return headers;
  }

  function reportLisFailure(action: LisFeedback['action'], error: unknown) {
    let message = action === 'save' ? 'Penyimpanan hasil gagal.' : 'Gagal mengambil hasil dari Mock LIS.';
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
    const savedDraft = { ...resultDraftFrom(result), resultSource, analyzerResult };
    setDraft(savedDraft);
    setDraftBaseline(savedDraft);
    if (draftKey) updateDraftCache(draftKey, undefined);
    onResultSaved(result, json.order_status);
    if (!isClinical) {
      setLisFeedback({
        action: 'save',
        error: false,
        message: `Hasil ${order.order_number} ${json.stored ? 'tersimpan di Supabase melalui LIS.' : 'tercatat untuk sesi demo ini.'}`,
      });
    }
  }


  const loadOrderIntoForm = (order: LabOrder) => {
    if (order.id === selectedOrderId) return true;
    if (hasDraft && !window.confirm('Draf order ini tetap tersedia selama halaman terbuka. Pindah order?')) return false;

    if (draftKey && hasDraft) updateDraftCache(draftKey, draft);
    const baseline = resultDraftFrom(results.find((result) => result.order_id === order.id));
    setSelectedOrderId(order.id);
    setDraftBaseline(baseline);
    setDraft((isSignedOrder(order.status) ? undefined : resultDrafts.get(draftOwner + order.id)) ?? baseline);
    pendingReportId.current = null;
    setNumericRequired(false);
    setLisFeedback(null);
    setSlideFeedback(null);
    setShowFhirPreview(false);
    return true;
  };

  const discardDraft = () => {
    if (!window.confirm('Buang draf hasil untuk order ini?')) return;
    setDraft(draftBaseline);
    if (draftKey) updateDraftCache(draftKey, undefined);
    setNumericRequired(false);
    setShowFhirPreview(false);
    setSlideFeedback(null);
    setLisFeedback(null);
  };

  const handleSlideFileChange = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.currentTarget.files?.[0];
    event.currentTarget.value = '';
    if (!file || readOnly || busy) return;
    if (!SLIDE_FORMATS.includes(file.type)) {
      setSlideFeedback({ error: true, message: 'Pilih foto berformat JPG, PNG, atau WebP.' });
      return;
    }
    if (!file.size || file.size > SLIDE_MAX_BYTES) {
      setSlideFeedback({ error: true, message: 'Ukuran foto harus lebih dari 0 dan maksimal 5 MB.' });
      return;
    }

    setUploadingSlide(true);
    setSlideFeedback(null);
    let bitmap: ImageBitmap | undefined;
    try {
      bitmap = await createImageBitmap(file);
      const scale = Math.min(1, 960 / Math.max(bitmap.width, bitmap.height));
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(bitmap.width * scale));
      canvas.height = Math.max(1, Math.round(bitmap.height * scale));
      const context = canvas.getContext('2d');
      if (!context) throw new Error('Canvas unavailable');
      context.fillStyle = '#fff';
      context.fillRect(0, 0, canvas.width, canvas.height);
      context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      const preview = canvas.toDataURL('image/jpeg', 0.82);
      if (!preview.startsWith('data:image/jpeg;base64,')) throw new Error('JPEG preview unavailable');
      setDraft((previous) => ({ ...previous, slideImageDataUrl: preview, slideCaption: '' }));
      setSlideFeedback({ error: false, message: 'Foto siap disimpan bersama laporan sinoptik.' });
    } catch {
      setSlideFeedback({ error: true, message: 'Foto gagal diproses. Periksa berkas lalu pilih kembali.' });
    } finally {
      bitmap?.close();
      setUploadingSlide(false);
    }
  };

  const handleFilterChange = (nextFilter: PathologyFilter) => {
    const nextList = nextFilter === 'all' ? analyticOrders :
      analyticOrders.filter((order) => order.loinc_test?.pathology_type === nextFilter);
    if (!nextList.some((order) => order.id === selectedOrderId)) {
      if (nextList[0] && !loadOrderIntoForm(nextList[0])) return;
      if (!nextList.length && hasDraft &&
        !window.confirm('Draf order ini tetap tersedia. Tampilkan filter tanpa order?')) return;
    }
    setTypeFilter(nextFilter);
  };

  const isClinical =
    (selectedOrder?.loinc_test?.pathology_type ?? 'clinical') === 'clinical';

  const usesAnalyzer = resultSource === 'analyzer';
  const selectedAnalyzerResult = usesAnalyzer ? analyzerResult : null;
  const displayedValue = usesAnalyzer ? String(analyzerResult?.numeric_value ?? '') : numericInput;
  const test = selectedOrder?.loinc_test;
  const { value: parsedNumeric, error: domainError } = parseNumericInput(displayedValue, test?.unit);
  const requiredMessage = usesAnalyzer ? 'Ambil hasil analyzer terlebih dahulu.' : 'Masukkan nilai numerik hasil pemeriksaan.';
  const numericError = domainError ?? (numericRequired && parsedNumeric === null
    ? requiredMessage
    : null);
  const liveClinicalFlag = parsedNumeric === null
    ? null
    : test ? evaluateClinicalFlag(parsedNumeric, test) : 'normal';

  const handleFetchAnalyzer = async () => {
    if (!selectedOrder || readOnly || busy) return;
    setLisFeedback(null);
    setSimulating(true);
    try {
      const response = await fetch('/api/lis/simulate', {
        method: 'POST',
        headers: await lisHeaders(),
        body: JSON.stringify({
          order_id: selectedOrder.id,
          loinc_code: selectedOrder.loinc_code,
          demo_specimen: demoSpecimen,
        }),
      });

      if (!response.ok) checkLisResponse(response, await response.json().catch(() => null), 'Mock LIS gagal merespons.');
      const json = (await response.json()) as SimulateResponse;
      if (typeof json.numeric_value !== 'number' || !Number.isFinite(json.numeric_value) ||
        json.diagnosticReport?.resourceType !== 'DiagnosticReport') {
        throw new LisRequestError(502, 'Mock LIS tidak mengembalikan hasil kuantitatif.');
      }
      updateDraft('analyzerResult', {
        numeric_value: json.numeric_value,
        diagnosticReport: json.diagnosticReport,
        qc_status: json.qc_status,
      });
      setNumericRequired(false);
    } catch (error) {
      reportLisFailure('fetch', error);
    } finally {
      setSimulating(false);
    }
  };

  const handleSaveClinicalResult = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedOrder || readOnly || busy) return;
    if (parsedNumeric === null || liveClinicalFlag === null) {
      setNumericRequired(true);
      (usesAnalyzer ? fetchAnalyzerRef : numericInputRef).current?.focus();
      return;
    }

    setLisFeedback(null);
    setSaving(true);
    try {
      const unit = selectedOrder.loinc_test?.unit ?? '';
      const flag = liveClinicalFlag;
      const reportId = existingResult?.fhir_diagnostic_report_id ??
        (pendingReportId.current ??= selectedAnalyzerResult?.diagnosticReport.id ?? `dr-fhir-${crypto.randomUUID()}`);
      const now = new Date().toISOString();
      const conclusion = pathologistNotes.trim() || undefined;

      const diagnosticReport: FHIRDiagnosticReport = selectedAnalyzerResult ? {
        ...selectedAnalyzerResult.diagnosticReport,
        id: reportId,
        conclusion,
      } : {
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
        conclusion,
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
    updateDraft('ihcPanel', ihcPanel.includes(marker)
      ? ihcPanel.filter((item) => item !== marker) : [...ihcPanel, marker]);
  };

  const addCustomIhcMarker = () => {
    const clean = customIhcInput.trim();
    if (!clean) return;
    if (!ihcPanel.includes(clean)) {
      updateDraft('ihcPanel', [...ihcPanel, clean]);
    }
    updateDraft('customIhcInput', '');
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
      updateDraft('paResultSummary', `${parts.join(' — ')} (Preliminary)`);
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
      {/* Kolom Kanan (7 cols): Form Analitik PK atau PA */}
      <div className="min-w-0 lg:col-span-7 lg:col-start-6 lg:row-start-1 [&_:focus-visible]:outline-2 [&_:focus-visible]:outline-offset-2 [&_:focus-visible]:outline-[var(--color-accent)]">
        <div className="card-elevated px-4 py-3 mb-3 lg:hidden">
          <label htmlFor="analytic-order-select" className="block mb-1.5 text-xs font-semibold text-[var(--color-ink)]">Order pemeriksaan</label>
          <select
            id="analytic-order-select"
            value={selectedOrder?.id ?? ''}
            disabled={busy}
            onChange={(event) => {
              const order = filteredOrders.find((item) => item.id === event.target.value);
              if (order) loadOrderIntoForm(order);
            }}
            className="min-w-0 w-full min-h-11 rounded-[var(--radius-control)] border border-[var(--color-rule-strong)] bg-[var(--color-surface)] px-2 text-sm text-[var(--color-ink)]"
          >
            {!selectedOrder && <option value="" disabled>Pilih order pemeriksaan</option>}
            {filteredOrders.map((order) => (
              <option key={order.id} value={order.id}>{order.order_number} / {order.patient?.full_name ?? 'Pasien'}</option>
            ))}
          </select>
        </div>
        {selectedOrder && (
          <section className="card-elevated px-4 py-3 mb-3" aria-labelledby="analytic-context">
            <h2 id="analytic-context" ref={orderContextRef} tabIndex={-1} className="mb-2 text-sm font-bold text-[var(--color-ink)]">
              {selectedOrder.loinc_test?.test_name ?? selectedOrder.loinc_code}
            </h2>
            <dl className="grid grid-cols-2 gap-x-4 gap-y-3 text-xs break-words">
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
            {hasDraft && (
              <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-[var(--color-rule)] pt-2">
                <p role="status" className="text-xs font-medium text-[var(--color-ink-2)]">Ada draf hasil yang belum disimpan.</p>
                <button type="button" disabled={busy} onClick={discardDraft} className="min-h-9 text-xs font-semibold text-[var(--color-ink-2)] underline">Buang draf</button>
              </div>
            )}
          </section>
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
            className="card-elevated p-4 sm:p-6"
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

            <div className="space-y-3">
              <div>
                <label htmlFor="pk-result-source" className="mb-1.5 block text-sm font-semibold text-[var(--color-ink-2)]">
                  Sumber hasil
                </label>
                <select
                  id="pk-result-source"
                  value={resultSource}
                  onChange={(event) => {
                    updateDraft('resultSource', event.target.value === 'analyzer' ? 'analyzer' : 'manual');
                    setNumericRequired(false);
                    setLisFeedback(null);
                    setShowFhirPreview(false);
                  }}
                  className="min-h-10 w-full rounded-[var(--radius-control)] border border-[var(--color-rule-strong)] bg-[var(--color-surface)] px-3 text-sm text-[var(--color-ink)] sm:w-auto"
                >
                  <option value="analyzer">Analyzer/LIS</option>
                  <option value="manual">Input manual</option>
                </select>
              </div>
              {usesAnalyzer && (
                <>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      ref={fetchAnalyzerRef}
                      onClick={handleFetchAnalyzer}
                      aria-describedby={numericError ? 'pk-numeric-error' : undefined}
                      className="inline-flex min-h-10 items-center gap-1.5 rounded-[var(--radius-control)] border border-[var(--color-accent-border)] bg-[var(--color-accent-soft)] px-3 text-xs font-semibold text-[var(--color-accent)] disabled:opacity-50"
                    >
                      <Cpu className="h-4 w-4" />
                      {simulating ? 'Mengambil hasil…' : 'Ambil hasil analyzer'}
                    </button>
                    <span aria-live="polite" className="text-xs text-[var(--color-muted)]">
                      {selectedAnalyzerResult?.qc_status === 'passed' ? 'Data sintetis (QC lulus)' : 'Data sintetis'}
                    </span>
                  </div>
                  {lisFeedback?.action === 'fetch' && requestFeedback}
                </>
              )}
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
                  <span aria-live="polite" className={cn('rounded-md border px-2.5 py-0.5 text-xs', ABNORMAL_FLAG_BADGE[liveClinicalFlag])}>
                    {ABNORMAL_FLAG_LABEL[liveClinicalFlag]}
                  </span>
                )}
              </div>

              <div className="flex flex-wrap gap-2.5">
                <div className="relative w-full">
                  <input
                    id="pk-numeric-input"
                    ref={numericInputRef}
                    type="text"
                    inputMode="decimal"
                    aria-invalid={Boolean(numericError)}
                    aria-describedby={numericError ? 'pk-numeric-error' : undefined}
                    value={displayedValue}
                    readOnly={usesAnalyzer}
                    onChange={(e) => {
                      updateDraft('numericInput', e.target.value);
                      setNumericRequired(false);
                    }}
                    placeholder={usesAnalyzer ? 'Belum ada hasil analyzer' : 'Masukkan nilai pemeriksaan'}
                    className="w-full h-10 rounded-[var(--radius-control)] border border-[var(--color-rule-strong)] bg-[var(--color-surface)] px-3 pr-16 text-sm font-mono text-[var(--color-ink)]"
                  />
                  {selectedOrder.loinc_test?.unit && (
                    <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs font-mono text-[var(--color-muted)]">
                      {selectedOrder.loinc_test.unit}
                    </span>
                  )}
                </div>

              </div>
              {numericError && (
                <p id="pk-numeric-error" aria-live="polite" className="text-xs font-semibold text-[var(--color-ink)]">
                  {numericError}
                </p>
              )}
            </div>

            {liveClinicalFlag && isCriticalFlag(liveClinicalFlag) && (
              <div role="alert" className="flex items-start gap-2.5 rounded-[var(--radius-control)] border border-[var(--color-critical-rule)] bg-[var(--color-critical-soft)] p-3.5 text-xs text-[var(--color-critical)]">
                <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                <div>
                  <p className="font-bold">
                    {ABNORMAL_FLAG_LABEL[liveClinicalFlag]} ({displayedValue.trim()} {selectedOrder.loinc_test?.unit})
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
                Catatan teknis pemeriksaan (opsional)
              </label>
              <textarea
                id="pk-notes-input"
                rows={3}
                value={pathologistNotes}
                onChange={(e) => updateDraft('pathologistNotes', e.target.value)}
                placeholder="Contoh pengenceran, pengulangan, atau interferensi spesimen"
                className="w-full rounded-[var(--radius-control)] border border-[var(--color-rule-strong)] bg-[var(--color-surface)] px-3 py-2 text-sm text-[var(--color-ink)]"
              />
            </div>

            {selectedAnalyzerResult && (
              <div className="space-y-2">
                <button
                  type="button"
                  aria-expanded={showFhirPreview}
                  aria-controls={showFhirPreview ? 'pk-fhir-preview' : undefined}
                  onClick={() => setShowFhirPreview((prev) => !prev)}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--color-accent)] cursor-pointer hover:underline"
                >
                  <Code2 className="h-3.5 w-3.5" />
                  {showFhirPreview
                    ? 'Sembunyikan Payload FHIR DiagnosticReport'
                    : 'Lihat Payload FHIR DiagnosticReport dari Analyzer'}
                </button>
                {showFhirPreview && (
                  <pre id="pk-fhir-preview" tabIndex={0} className="rounded-lg bg-slate-900 text-slate-100 p-3.5 text-[11px] font-mono overflow-x-auto max-h-56">
                    {JSON.stringify(selectedAnalyzerResult.diagnosticReport, null, 2)}
                  </pre>
                )}
              </div>
            )}

            {lisFeedback?.action === 'save' && requestFeedback}
            <div className="flex justify-end pt-2 border-t border-[var(--color-rule)] [&>button]:w-full sm:[&>button]:w-auto">
              <button
                type="submit"
                disabled={saving}
                className="h-10 px-5 rounded-[var(--radius-control)] bg-[var(--color-accent)] hover:bg-[var(--color-accent-deep)] text-[var(--color-accent-ink)] text-sm font-semibold inline-flex items-center gap-2 transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
              >
                <Save className="h-4 w-4" />
                {saving ? 'Menyimpan…' : 'Simpan hasil awal'}
              </button>
            </div>
            </fieldset>
          </form>
        ) : (
          <form
            onSubmit={handleSaveAnatomicalResult}
            className="card-elevated p-4 sm:p-6"
          >
            <fieldset disabled={readOnly || busy} className="min-w-0 space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3 border-b border-[var(--color-rule)] pb-4">
              <div>
                <div className="flex items-center gap-2">
                  <Microscope className="h-4 w-4 text-[var(--color-accent)]" />
                  <h2 className="text-base font-bold text-[var(--color-ink)]">
                    Laporan sinoptik patologi anatomi
                  </h2>
                </div>
              </div>
              <span className="px-2.5 py-1 rounded-md text-xs font-mono font-semibold bg-violet-50 text-violet-700 border border-violet-200 self-start">
                LOINC {selectedOrder.loinc_code}
              </span>
            </div>

            <section aria-labelledby="pa-findings" className="space-y-3">
              <h3 id="pa-findings" className="text-sm font-bold text-[var(--color-ink)]">Temuan histopatologi</h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-[var(--color-ink-2)] mb-1.5" htmlFor="pa-histology">
                  Jenis histologis
                </label>
                <input
                  type="text"
                  id="pa-histology"
                  value={histologicType}
                  onChange={(e) => updateDraft('histologicType', e.target.value)}
                  placeholder="Contoh: Invasive Carcinoma of No Special Type (NST)"
                  className="w-full h-10 rounded-[var(--radius-control)] border border-[var(--color-rule-strong)] bg-[var(--color-surface)] px-3 text-sm text-[var(--color-ink)]"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[var(--color-ink-2)] mb-1.5" htmlFor="pa-grade">
                  Grade Nottingham
                </label>
                <input
                  type="text"
                  id="pa-grade"
                  value={nottinghamGrade}
                  onChange={(e) => updateDraft('nottinghamGrade', e.target.value)}
                  placeholder="Contoh: Grade 2 (Score 6/9)"
                  className="w-full h-10 rounded-[var(--radius-control)] border border-[var(--color-rule-strong)] bg-[var(--color-surface)] px-3 text-sm text-[var(--color-ink)]"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[var(--color-ink-2)] mb-1.5" htmlFor="pa-size">
                  Ukuran tumor (cm)
                </label>
                <input
                  type="number"
                  step="0.1"
                  min="0"
                  id="pa-size"
                  value={tumorSizeCm}
                  onChange={(e) => updateDraft('tumorSizeCm', e.target.value)}
                  placeholder="Contoh: 2.4"
                  className="w-full h-10 rounded-[var(--radius-control)] border border-[var(--color-rule-strong)] bg-[var(--color-surface)] px-3 text-sm font-mono text-[var(--color-ink)]"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[var(--color-ink-2)] mb-1.5" htmlFor="pa-margins">
                  Margin bedah
                </label>
                <input
                  type="text"
                  id="pa-margins"
                  value={margins}
                  onChange={(e) => updateDraft('margins', e.target.value)}
                  placeholder="Contoh: Negatif (jarak terdekat 3 mm)"
                  className="w-full h-10 rounded-[var(--radius-control)] border border-[var(--color-rule-strong)] bg-[var(--color-surface)] px-3 text-sm text-[var(--color-ink)]"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[var(--color-ink-2)] mb-1.5" htmlFor="pa-bethesda">
                  Kategori Bethesda (sitologi)
                </label>
                <input
                  type="text"
                  id="pa-bethesda"
                  value={bethesdaCategory}
                  onChange={(e) => updateDraft('bethesdaCategory', e.target.value)}
                  placeholder="Opsional untuk Pap Smear / FNAB"
                  className="w-full h-10 rounded-[var(--radius-control)] border border-[var(--color-rule-strong)] bg-[var(--color-surface)] px-3 text-sm text-[var(--color-ink)]"
                />
              </div>
            </div>
            </section>

            <section aria-labelledby="pa-staging" className="space-y-3 border-t border-[var(--color-rule)] pt-4">
              <h3 id="pa-staging" className="text-sm font-bold text-[var(--color-ink)]">Stadium dan imunohistokimia</h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-[var(--color-ink-2)] mb-1.5" htmlFor="pa-stage">
                  Stadium pTNM
                </label>
                <input
                  type="text"
                  id="pa-stage"
                  value={ptnmStage}
                  onChange={(e) => updateDraft('ptnmStage', e.target.value)}
                  placeholder="Contoh: pT2 N0 M0"
                  className="w-full h-10 rounded-[var(--radius-control)] border border-[var(--color-rule-strong)] bg-[var(--color-surface)] px-3 text-sm font-mono text-[var(--color-ink)]"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[var(--color-ink-2)] mb-1.5" htmlFor="pa-nodes">
                  Status kelenjar getah bening
                </label>
                <input
                  type="text"
                  id="pa-nodes"
                  value={lymphNodeStatus}
                  onChange={(e) => updateDraft('lymphNodeStatus', e.target.value)}
                  placeholder="Contoh: 0/12 KGB positif (pN0)"
                  className="w-full h-10 rounded-[var(--radius-control)] border border-[var(--color-rule-strong)] bg-[var(--color-surface)] px-3 text-sm text-[var(--color-ink)]"
                />
              </div>


              </div>
            {/* IHC Panel Selector */}
            <div className="space-y-2">
              <p id="pa-ihc-label" className="text-xs font-semibold text-[var(--color-ink-2)]">
                Panel imunohistokimia (IHK)
              </p>
              <div role="group" aria-labelledby="pa-ihc-label" className="flex flex-wrap gap-2">
                {IHC_PANEL_OPTIONS.map((marker) => {
                  const selected = ihcPanel.includes(marker);
                  return (
                    <button
                      key={marker}
                      type="button"
                      aria-pressed={selected}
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
                      aria-label={"Hapus marker " + custom}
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
                  aria-label="Marker IHK tambahan"
                  value={customIhcInput}
                  onKeyDown={(event) => {
                    if (event.key !== 'Enter') return;
                    event.preventDefault();
                    addCustomIhcMarker();
                  }}
                  onChange={(e) => updateDraft('customIhcInput', e.target.value)}
                  placeholder="Tambah marker IHK lain (mis. GATA3, TTF-1)..."
                  className="min-w-0 flex-1 h-10 rounded-[var(--radius-control)] border border-[var(--color-rule)] bg-[var(--color-surface)] px-3 text-xs text-[var(--color-ink)]"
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

            </section>

            <section id="pa-report-panel" aria-labelledby="pa-report" className="scroll-mt-20 space-y-4 border-t border-[var(--color-rule)] pt-4">
              <h3 id="pa-report" className="text-sm font-bold text-[var(--color-ink)]">Preparat H&E dan ringkasan</h3>
              <div className="rounded-[var(--radius-control)] border border-[var(--color-rule)] bg-[var(--color-paper)] p-3 space-y-3">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="space-y-1">
                    <p className="text-xs font-semibold text-[var(--color-ink)]">Foto preparat H&E</p>
                    <p id="pa-slide-guide" className="text-xs text-[var(--color-muted)]">JPG, PNG, atau WebP. Maksimal 5 MB.</p>
                  </div>
                  {slideImageDataUrl && (
                    <button
                      type="button"
                      onClick={() => {
                        setDraft((previous) => ({ ...previous, slideImageDataUrl: '', slideCaption: '' }));
                        setSlideFeedback(null);
                      }}
                      className="min-h-10 px-2 text-xs font-semibold text-[var(--color-ink-2)] inline-flex items-center gap-1"
                    >
                      <Trash2 className="h-4 w-4" aria-hidden="true" />
                      Hapus foto
                    </button>
                  )}
                </div>
                <div className="relative">
                  <input
                    id="pa-slide"
                    type="file"
                    accept={SLIDE_FORMATS.join(',')}
                    aria-describedby="pa-slide-guide pa-slide-state"
                    onChange={handleSlideFileChange}
                    className="peer sr-only"
                  />
                  <label
                    htmlFor="pa-slide"
                    className="inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-[var(--radius-control)] border border-[var(--color-accent-border)] bg-[var(--color-accent-soft)] px-3 text-xs font-semibold text-[var(--color-accent)] peer-disabled:cursor-not-allowed peer-disabled:opacity-60 peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-[var(--color-accent)]"
                  >
                    <Upload className="h-4 w-4" aria-hidden="true" />
                    {slideImageDataUrl ? 'Ganti foto preparat' : 'Pilih foto preparat'}
                  </label>
                </div>
                {uploadingSlide && <p role="status" className="text-xs text-[var(--color-muted)]">Memproses foto…</p>}
                {slideFeedback && (
                  <p role={slideFeedback.error ? 'alert' : 'status'} className="text-xs font-medium text-[var(--color-ink)]">
                    {slideFeedback.message}
                  </p>
                )}
                <figure>
                  <div className="relative h-44 sm:h-52 rounded-[var(--radius-control)] overflow-hidden border border-[var(--color-rule)] bg-[var(--color-surface)]">
                    <Image
                      src={slideImageDataUrl || '/images/histopathology-breast.jpg'}
                      alt={slideImageDataUrl ? 'Pratinjau foto preparat H&E' : 'Contoh foto preparat histopatologi H&E'}
                      fill
                      unoptimized={Boolean(slideImageDataUrl)}
                      sizes="(max-width: 1024px) 100vw, 560px"
                      className="object-contain"
                    />
                  </div>
                  <figcaption id="pa-slide-state" className="mt-1.5 text-xs text-[var(--color-muted)]">
                    {slideImageDataUrl ? 'Pratinjau foto laporan' : 'Foto contoh bawaan'}
                  </figcaption>
                </figure>
                {slideImageDataUrl && (
                  <div>
                    <label htmlFor="pa-slide-caption" className="block mb-1.5 text-xs font-semibold text-[var(--color-ink-2)]">Keterangan foto</label>
                    <input
                      id="pa-slide-caption"
                      type="text"
                      value={slideCaption}
                      onChange={(event) => updateDraft('slideCaption', event.target.value)}
                      placeholder="Contoh: Pulasan H&E, pembesaran 200×"
                      className="w-full h-10 rounded-[var(--radius-control)] border border-[var(--color-rule-strong)] bg-[var(--color-surface)] px-3 text-sm text-[var(--color-ink)]"
                    />
                  </div>
                )}
              </div>
            {/* Kesimpulan & Abnormal Flag */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div className="sm:col-span-2">
                <div className="flex items-center justify-between mb-1.5">
                  <label htmlFor="pa-summary" className="block text-xs font-semibold text-[var(--color-ink-2)]">
                    Ringkasan diagnosis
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
                  id="pa-summary"
                  value={paResultSummary}
                  onChange={(e) => updateDraft('paResultSummary', e.target.value)}
                  placeholder="Ringkasan diagnosis Patologi Anatomi..."
                  className="w-full h-10 rounded-[var(--radius-control)] border border-[var(--color-rule-strong)] bg-[var(--color-surface)] px-3 text-sm text-[var(--color-ink)]"
                />
              </div>

              <div>
                <label htmlFor="pa-interpretation" className="block text-xs font-semibold text-[var(--color-ink-2)] mb-1.5">
                  Interpretasi hasil
                </label>
                <select
                  id="pa-interpretation"
                  value={paAbnormalFlag}
                  onChange={(e) =>
                    updateDraft('paAbnormalFlag', e.target.value as AbnormalFlag)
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
              <label htmlFor="pa-notes" className="block text-xs font-semibold text-[var(--color-ink-2)] mb-1.5">
                Catatan mikroskopis dan rekomendasi patolog
              </label>
              <textarea
                id="pa-notes"
                rows={3}
                value={pathologistNotes}
                onChange={(e) => updateDraft('pathologistNotes', e.target.value)}
                placeholder="Deskripsi makroskopis/mikroskopis atau rekomendasi pulasan lanjutan..."
                className="w-full rounded-[var(--radius-control)] border border-[var(--color-rule-strong)] bg-[var(--color-surface)] px-3 py-2 text-sm text-[var(--color-ink)]"
              />
            </div>

            </section>

            {lisFeedback?.action === 'save' && requestFeedback}
            <div className="flex justify-end pt-2 border-t border-[var(--color-rule)] [&>button]:w-full sm:[&>button]:w-auto">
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

      {/* Kolom Kiri (5 cols): Daftar Order Analitik */}
      <div className="min-w-0 lg:col-span-5 lg:col-start-1 lg:row-start-1 card-elevated overflow-hidden [&_:focus-visible]:outline-2 [&_:focus-visible]:-outline-offset-2 [&_:focus-visible]:outline-[var(--color-accent)]">
        <div className="px-5 py-4 border-b border-[var(--color-rule)] space-y-3">
          <div>
            <h2 className="text-sm font-bold text-[var(--color-ink)]">
              Pilih Order Pemeriksaan ({filteredOrders.length})
            </h2>
          </div>

          <div role="group" aria-label="Filter jenis patologi" className="inline-flex flex-wrap rounded-[var(--radius-control)] border border-[var(--color-rule)] bg-[var(--color-paper)] p-0.5 text-xs">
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
                aria-pressed={typeFilter === tab.id}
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
                aria-pressed={isSelected}
                onClick={() => {
                  if (isSelected) orderContextRef.current?.focus();
                  else if (loadOrderIntoForm(order)) focusOrderContext.current = true;
                }}
                className={cn(
                  'w-full text-left px-5 py-3.5 space-y-1.5 transition-colors cursor-pointer',
                  isSelected
                    ? 'bg-[var(--color-accent-soft)]/70'
                    : 'hover:bg-[var(--color-paper)]'
                )}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-mono text-xs font-bold text-[var(--color-ink)]">
                    {order.order_number}
                  </span>
                  <div className="flex flex-wrap items-center gap-1.5">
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
                  {(isSelected ? hasDraft : resultDrafts.has(draftOwner + order.id)) && ' / Ada draf'}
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
    </div>
  );
}
