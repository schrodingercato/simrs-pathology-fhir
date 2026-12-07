import { Suspense } from 'react';
import { connection } from 'next/server';
import Link from 'next/link';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Clock,
  FileText,
  FlaskConical,
  Microscope,
  ShieldAlert,
  Stethoscope,
} from 'lucide-react';
import { isSupabaseConfigured, supabase } from '@/lib/supabase';
import {
  MOCK_AUDIT_LOGS,
  MOCK_LAB_ORDERS,
  MOCK_LAB_RESULTS,
  MOCK_LOINC_CATALOG,
  MOCK_PATIENTS,
} from '@/lib/mock-data';
import { formatDateTime } from '@/lib/utils';
import type {
  AuditLog,
  LabOrder,
  LabResult,
  LoincTest,
  Patient,
} from '@/types/simrs';

interface DashboardData {
  orders: LabOrder[];
  results: LabResult[];
  auditLogs: AuditLog[];
  usingFallback: boolean;
}

async function getDashboardData(): Promise<DashboardData> {
  await connection();
  if (!isSupabaseConfigured) {
    return {
      orders: MOCK_LAB_ORDERS,
      results: MOCK_LAB_RESULTS,
      auditLogs: MOCK_AUDIT_LOGS,
      usingFallback: true,
    };
  }

  try {
    const [ordersRes, patientsRes, loincRes, resultsRes, auditRes] =
      await Promise.all([
        supabase
          .from('lab_orders')
          .select('*')
          .order('created_at', { ascending: false })
          .limit(20),
        supabase.from('patients').select('*'),
        supabase.from('loinc_catalog').select('*'),
        supabase.from('lab_results').select('*'),
        supabase
          .from('audit_logs')
          .select('*')
          .order('created_at', { ascending: false })
          .limit(10),
      ]);

    if (ordersRes.error || resultsRes.error || auditRes.error) {
      return {
        orders: MOCK_LAB_ORDERS,
        results: MOCK_LAB_RESULTS,
        auditLogs: MOCK_AUDIT_LOGS,
        usingFallback: true,
      };
    }

    const patientMap = new Map<string, Patient>(
      ((patientsRes.data as Patient[] | null) ?? MOCK_PATIENTS).map((p) => [
        p.id,
        p,
      ])
    );
    const loincMap = new Map<string, LoincTest>(
      ((loincRes.data as LoincTest[] | null) ?? MOCK_LOINC_CATALOG).map((l) => [
        l.code,
        l,
      ])
    );

    const enrichedOrders = ((ordersRes.data as LabOrder[] | null) ?? []).map(
      (order) => ({
        ...order,
        patient: patientMap.get(order.patient_id),
        loinc_test: loincMap.get(order.loinc_code),
      })
    );

    return {
      orders: enrichedOrders,
      results: (resultsRes.data as LabResult[] | null) ?? [],
      auditLogs: (auditRes.data as AuditLog[] | null) ?? [],
      usingFallback: false,
    };
  } catch {
    return {
      orders: MOCK_LAB_ORDERS,
      results: MOCK_LAB_RESULTS,
      auditLogs: MOCK_AUDIT_LOGS,
      usingFallback: true,
    };
  }
}

const PRIORITY_STYLE: Record<string, string> = {
  stat: 'bg-rose-50 text-rose-700 border-rose-200',
  urgent: 'bg-amber-50 text-amber-800 border-amber-200',
  routine: 'bg-slate-100 text-slate-700 border-slate-200',
};

const STATUS_STYLE: Record<string, string> = {
  ordered: 'bg-sky-50 text-sky-700 border-sky-200',
  specimen_collected: 'bg-cyan-50 text-cyan-700 border-cyan-200',
  in_progress: 'bg-amber-50 text-amber-800 border-amber-200',
  preliminary: 'bg-indigo-50 text-indigo-700 border-indigo-200',
  final: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  amended: 'bg-purple-50 text-purple-700 border-purple-200',
  rejected: 'bg-rose-50 text-rose-700 border-rose-200',
};

export default function DashboardPage() {
  return (
    <Suspense
      fallback={
        <div className="rounded-2xl bg-white border border-slate-200 p-8 text-sm text-slate-500">
          Memuat Dashboard Patologi...
        </div>
      }
    >
      <DashboardContent />
    </Suspense>
  );
}

async function DashboardContent() {
  const { orders, results, auditLogs, usingFallback } =
    await getDashboardData();

  const totalOrders = orders.length;
  const pendingOrders = orders.filter((o) =>
    ['ordered', 'specimen_collected', 'in_progress', 'preliminary'].includes(
      o.status
    )
  ).length;
  const criticalResults = results.filter(
    (r) => r.abnormal_flag === 'critical_high' || r.abnormal_flag === 'critical_low'
  );
  const finalizedCount = orders.filter((o) => o.status === 'final').length;

  const orderById = new Map(orders.map((o) => [o.id, o]));

  return (
    <div className="space-y-6">
      {/* Header Section */}
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div>
          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-teal-700 bg-teal-50 border border-teal-200 px-2.5 py-1 rounded-full">
            <Microscope className="h-3.5 w-3.5" />
            Instalasi Patologi Klinik & Patologi Anatomi
          </span>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 mt-2">
            Dashboard Operasional Patologi
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Pemantauan order CPOE, pelacakan spesimen SNOMED CT, peringatan
            nilai kritis, dan jejak audit berstandar HL7 FHIR R4.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <Link
            href="/dokter"
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-teal-700 text-white text-sm font-semibold shadow-sm hover:bg-teal-800 transition-colors"
          >
            <Stethoscope className="h-4 w-4" />
            Portal Dokter
          </Link>
          <Link
            href="/lab"
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-white border border-slate-200 text-slate-800 text-sm font-semibold shadow-2xs hover:bg-slate-50 transition-colors"
          >
            <FlaskConical className="h-4 w-4 text-teal-700" />
            Workbench Lab
          </Link>
        </div>
      </div>

      {/* Env Fallback Banner */}
      {usingFallback && (
        <div className="rounded-2xl border border-amber-200 bg-amber-50/80 px-4 py-3.5 flex items-start gap-3">
          <AlertTriangle className="h-5 w-5 text-amber-600 shrink-0 mt-0.5" />
          <div className="text-xs sm:text-sm text-amber-900">
            <p className="font-semibold">
              Menampilkan Data Simulasi Bawaan (Supabase Belum Dikonfigurasi)
            </p>
            <p className="text-amber-800 mt-0.5">
              Aplikasi tetap berjalan aman tanpa crash. Isi{' '}
              <code className="px-1.5 py-0.5 rounded bg-amber-100 font-mono text-xs">
                NEXT_PUBLIC_SUPABASE_URL
              </code>{' '}
              dan{' '}
              <code className="px-1.5 py-0.5 rounded bg-amber-100 font-mono text-xs">
                NEXT_PUBLIC_SUPABASE_ANON_KEY
              </code>{' '}
              di{' '}
              <code className="px-1.5 py-0.5 rounded bg-amber-100 font-mono text-xs">
                .env.local
              </code>{' '}
              lalu jalankan{' '}
              <code className="px-1.5 py-0.5 rounded bg-amber-100 font-mono text-xs">
                supabase/schema.sql
              </code>{' '}
              untuk mengaktifkan database live.
            </p>
          </div>
        </div>
      )}

      {/* KPI Cards */}
      <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="rounded-2xl bg-white/90 backdrop-blur-md border border-slate-200/80 p-5 shadow-2xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              Total Order Lab
            </span>
            <FileText className="h-5 w-5 text-sky-600" />
          </div>
          <p className="text-3xl font-bold text-slate-900 mt-3">
            {totalOrders}
          </p>
          <p className="text-xs text-slate-500 mt-1">
            Terpetakan ke FHIR ServiceRequest
          </p>
        </div>

        <div className="rounded-2xl bg-white/90 backdrop-blur-md border border-slate-200/80 p-5 shadow-2xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              Sampel Tertunda
            </span>
            <Clock className="h-5 w-5 text-amber-600" />
          </div>
          <p className="text-3xl font-bold text-slate-900 mt-3">
            {pendingOrders}
          </p>
          <p className="text-xs text-slate-500 mt-1">
            Menunggu pre-analitik / proses lab
          </p>
        </div>

        <div className="rounded-2xl bg-rose-50/70 backdrop-blur-md border border-rose-200 p-5 shadow-2xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-rose-700">
              Critical Value Alert
            </span>
            <ShieldAlert className="h-5 w-5 text-rose-600" />
          </div>
          <p className="text-3xl font-bold text-rose-700 mt-3">
            {criticalResults.length}
          </p>
          <p className="text-xs text-rose-700/80 mt-1">
            Memerlukan pelaporan segera ke DPJP
          </p>
        </div>

        <div className="rounded-2xl bg-white/90 backdrop-blur-md border border-slate-200/80 p-5 shadow-2xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              Hasil Terverifikasi
            </span>
            <CheckCircle2 className="h-5 w-5 text-emerald-600" />
          </div>
          <p className="text-3xl font-bold text-slate-900 mt-3">
            {finalizedCount}
          </p>
          <p className="text-xs text-slate-500 mt-1">
            DiagnosticReport berstatus final
          </p>
        </div>
      </section>

      {/* Critical Value Banner */}
      {criticalResults.length > 0 && (
        <section className="rounded-2xl border border-rose-200 bg-white shadow-2xs overflow-hidden">
          <div className="bg-rose-600 px-5 py-3 flex items-center justify-between text-white">
            <div className="flex items-center gap-2">
              <ShieldAlert className="h-5 w-5" />
              <h2 className="text-sm font-bold tracking-wide uppercase">
                Peringatan Nilai Kritis (Critical Value Notification)
              </h2>
            </div>
            <span className="text-xs font-semibold bg-white/20 px-2.5 py-0.5 rounded-full">
              Prioritas Klinis Tinggi
            </span>
          </div>
          <div className="divide-y divide-rose-100">
            {criticalResults.map((res) => {
              const linkedOrder = orderById.get(res.order_id);
              return (
                <div
                  key={res.id}
                  className="p-4 sm:px-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-rose-50/40"
                >
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-bold text-slate-900">
                        {linkedOrder?.patient?.full_name ?? 'Pasien Terdaftar'}
                      </span>
                      <span className="text-xs font-mono px-2 py-0.5 rounded bg-slate-100 text-slate-700">
                        {linkedOrder?.patient?.mrn ?? '-'}
                      </span>
                      <span className="text-xs font-semibold px-2 py-0.5 rounded-full bg-rose-100 text-rose-800 border border-rose-200">
                        {res.abnormal_flag.toUpperCase()}
                      </span>
                    </div>
                    <p className="text-xs text-slate-600 mt-1">
                      {linkedOrder?.loinc_test?.test_name ??
                        linkedOrder?.loinc_code}{' '}
                      • Hasil:{' '}
                      <span className="font-bold text-rose-700">
                        {res.result_value}
                      </span>
                    </p>
                    {res.pathologist_notes && (
                      <p className="text-xs text-slate-700 mt-1 italic">
                        {res.pathologist_notes}
                      </p>
                    )}
                  </div>
                  <div className="text-xs text-slate-500 shrink-0">
                    Diverifikasi: {res.verified_by ?? 'Menunggu Sign-Off'}
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Main Grid: Orders + Audit Trail */}
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
        {/* Recent Lab Orders */}
        <section className="xl:col-span-2 rounded-2xl bg-white/90 backdrop-blur-md border border-slate-200/80 shadow-2xs overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200/80 flex items-center justify-between">
            <div>
              <h2 className="text-base font-bold text-slate-900">
                Antrean Order Pemeriksaan Terbaru
              </h2>
              <p className="text-xs text-slate-500">
                Gabungan Patologi Klinik & Patologi Anatomi (LOINC + SNOMED CT)
              </p>
            </div>
            <Link
              href="/lab"
              className="text-xs font-semibold text-teal-700 hover:text-teal-800 inline-flex items-center gap-1"
            >
              Kelola di Workbench <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50/90 border-b border-slate-200/80 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                  <th className="py-3 px-4">Order & Pasien</th>
                  <th className="py-3 px-4">Pemeriksaan (LOINC)</th>
                  <th className="py-3 px-4">Prioritas</th>
                  <th className="py-3 px-4">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {orders.map((order) => (
                  <tr key={order.id} className="hover:bg-slate-50/70">
                    <td className="py-3.5 px-4">
                      <p className="font-mono text-xs font-semibold text-teal-700">
                        {order.order_number}
                      </p>
                      <p className="font-semibold text-slate-900 mt-0.5">
                        {order.patient?.full_name ?? 'Pasien'}
                      </p>
                      <p className="text-xs text-slate-500">
                        {order.patient?.mrn ?? '-'} • {order.doctor_name}
                      </p>
                    </td>
                    <td className="py-3.5 px-4">
                      <p className="font-medium text-slate-800">
                        {order.loinc_test?.test_name ?? order.loinc_code}
                      </p>
                      <div className="flex items-center gap-2 mt-1">
                        <span className="font-mono text-[11px] px-1.5 py-0.5 rounded bg-slate-100 text-slate-700">
                          LOINC {order.loinc_code}
                        </span>
                        <span className="text-[11px] text-slate-500 capitalize">
                          {order.loinc_test?.pathology_type === 'anatomical'
                            ? 'Patologi Anatomi'
                            : 'Patologi Klinik'}
                        </span>
                      </div>
                    </td>
                    <td className="py-3.5 px-4">
                      <span
                        className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold uppercase border ${
                          PRIORITY_STYLE[order.priority] ??
                          PRIORITY_STYLE.routine
                        }`}
                      >
                        {order.priority}
                      </span>
                    </td>
                    <td className="py-3.5 px-4">
                      <span
                        className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold border ${
                          STATUS_STYLE[order.status] ?? STATUS_STYLE.ordered
                        }`}
                      >
                        {order.status.replace('_', ' ')}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        {/* Recent Audit Trail */}
        <section className="rounded-2xl bg-white/90 backdrop-blur-md border border-slate-200/80 shadow-2xs overflow-hidden flex flex-col">
          <div className="px-5 py-4 border-b border-slate-200/80">
            <h2 className="text-base font-bold text-slate-900">
              Audit Trail Terbaru
            </h2>
            <p className="text-xs text-slate-500">
              Log kepatuhan aksi klinis & interoperabilitas FHIR
            </p>
          </div>
          <div className="divide-y divide-slate-100 flex-1">
            {auditLogs.map((log) => (
              <div key={log.id} className="p-4 hover:bg-slate-50/70">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-[11px] font-semibold px-2 py-0.5 rounded bg-slate-100 text-slate-800">
                    {log.action}
                  </span>
                  <span className="text-[11px] text-slate-400">
                    {formatDateTime(log.created_at)}
                  </span>
                </div>
                <p className="text-xs font-semibold text-slate-800 mt-1.5">
                  {log.actor_name}
                </p>
                <p className="text-[11px] text-slate-500">
                  {log.actor_role} • {log.resource_type} ({log.resource_id})
                </p>
              </div>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}
