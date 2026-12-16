import { NextResponse, connection } from 'next/server';
import { evaluateTatStatus, type TatState } from '@/lib/clinical';
import {
  MOCK_LAB_ORDERS,
  MOCK_LAB_RESULTS,
  MOCK_SPECIMENS,
} from '@/lib/mock-data';
import { isSupabaseConfigured, supabase } from '@/lib/supabase';
import type {
  AbnormalFlag,
  OrderPriority,
  OrderStatus,
  SpecimenStatus,
} from '@/types/simrs';
import {
  ORDER_PRIORITIES,
  ORDER_STATUSES,
  SPECIMEN_STATUSES,
  serverError,
} from '../_lib/helpers';

/**
 * STATISTIK ORDER (Anggota 3) — src/app/api/orders/stats/route.ts
 * ----------------------------------------------------------------------------
 * GET /api/orders/stats
 *
 * Ringkasan untuk dashboard: jumlah order per status & prioritas, kepatuhan
 * Turnaround Time (TAT) order yang masih aktif, tingkat penolakan spesimen,
 * dan jumlah hasil bernilai kritis.
 */

interface StatsOrderRow {
  status: OrderStatus;
  priority: OrderPriority;
  created_at: string;
  specimens: { status: SpecimenStatus }[] | null;
  lab_results: { abnormal_flag: AbnormalFlag }[] | null;
}

function zeroCounts<T extends string>(keys: readonly T[]): Record<T, number> {
  return Object.fromEntries(keys.map((k) => [k, 0])) as Record<T, number>;
}

function computeStats(rows: StatsOrderRow[]) {
  const byStatus = zeroCounts(ORDER_STATUSES);
  const byPriority = zeroCounts(ORDER_PRIORITIES);
  const specimenByStatus = zeroCounts(SPECIMEN_STATUSES);
  const tatActive: Record<Exclude<TatState, 'completed'>, number> = {
    on_track: 0,
    warning: 0,
    overdue: 0,
  };
  let criticalResults = 0;
  let ordersWithCritical = 0;

  for (const row of rows) {
    byStatus[row.status] = (byStatus[row.status] ?? 0) + 1;
    byPriority[row.priority] = (byPriority[row.priority] ?? 0) + 1;

    const tat = evaluateTatStatus(row.created_at, row.priority, row.status);
    if (tat.state !== 'completed') tatActive[tat.state] += 1;

    for (const s of row.specimens ?? []) {
      specimenByStatus[s.status] = (specimenByStatus[s.status] ?? 0) + 1;
    }

    const criticalCount = (row.lab_results ?? []).filter(
      (r) => r.abnormal_flag === 'critical_low' || r.abnormal_flag === 'critical_high'
    ).length;
    criticalResults += criticalCount;
    if (criticalCount > 0) ordersWithCritical += 1;
  }

  const totalSpecimens = Object.values(specimenByStatus).reduce((a, b) => a + b, 0);
  const rejectedSpecimens = totalSpecimens - specimenByStatus.acceptable;
  const activeOrders = tatActive.on_track + tatActive.warning + tatActive.overdue;

  return {
    total_orders: rows.length,
    active_orders: activeOrders,
    completed_orders: byStatus.final + byStatus.amended,
    by_status: byStatus,
    by_priority: byPriority,
    tat_active_orders: {
      ...tatActive,
      on_time_rate_percent:
        activeOrders === 0
          ? 100
          : Math.round(((activeOrders - tatActive.overdue) / activeOrders) * 1000) / 10,
    },
    specimens: {
      total: totalSpecimens,
      by_status: specimenByStatus,
      rejection_rate_percent:
        totalSpecimens === 0
          ? 0
          : Math.round((rejectedSpecimens / totalSpecimens) * 1000) / 10,
    },
    critical_values: {
      total_results: criticalResults,
      orders_affected: ordersWithCritical,
    },
    generated_at: new Date().toISOString(),
  };
}

export async function GET() {
  // Tandai sebagai dinamis: statistik dihitung ulang setiap request,
  // bukan dibekukan saat `npm run build`.
  await connection();

  if (!isSupabaseConfigured) {
    const rows: StatsOrderRow[] = MOCK_LAB_ORDERS.map((o) => ({
      status: o.status,
      priority: o.priority,
      created_at: o.created_at,
      specimens: MOCK_SPECIMENS.filter((s) => s.order_id === o.id),
      lab_results: MOCK_LAB_RESULTS.filter((r) => r.order_id === o.id),
    }));
    return NextResponse.json({ source: 'mock-fallback', data: computeStats(rows) });
  }

  const { data, error } = await supabase
    .from('lab_orders')
    .select('status, priority, created_at, specimens(status), lab_results(abnormal_flag)');

  if (error) return serverError('Gagal menghitung statistik order.', error.message);

  return NextResponse.json({
    source: 'supabase',
    data: computeStats((data ?? []) as StatsOrderRow[]),
  });
}
