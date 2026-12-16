import { Suspense } from 'react';
import { connection } from 'next/server';
import { DashboardTabs } from '@/components/DashboardTabs';
import {
  MOCK_AUDIT_LOGS,
  MOCK_LAB_ORDERS,
  MOCK_LAB_RESULTS,
  MOCK_LOINC_CATALOG,
  MOCK_PATIENTS,
} from '@/lib/mock-data';
import { isSupabaseConfigured, supabase } from '@/lib/supabase';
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

    const rawOrders = ((ordersRes.data as Array<LabOrder & { workspace_owner?: string }> | null) ?? []).filter(
      (o) => !o.workspace_owner || o.workspace_owner === 'simulation'
    );
    if (rawOrders.length === 0) {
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

    const enrichedOrders = rawOrders.map((order) => ({
      ...order,
      patient: patientMap.get(order.patient_id),
      loinc_test: loincMap.get(order.loinc_code),
    }));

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

export default function DashboardPage() {
  return (
    <Suspense
      fallback={
        <div className="py-12 text-sm text-[var(--color-muted)]">
          Memuat ringkasan patologi...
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

  return (
    <DashboardTabs
      orders={orders}
      results={results}
      auditLogs={auditLogs}
      usingFallback={usingFallback}
    />
  );
}
