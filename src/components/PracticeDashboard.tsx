'use client';

import React, { useCallback, useEffect, useState } from 'react';
import {
  CheckCircle2,
  ClipboardPlus,
  RefreshCw,
  RotateCcw,
  Send,
  UserPlus,
} from 'lucide-react';
import { useUserRole } from '@/components/RoleProvider';
import { formatDateTime } from '@/lib/utils';
import type {
  Gender,
  LabOrder,
  LoincTest,
  OrderPriority,
  Patient,
} from '@/types/simrs';

export function PracticeDashboard() {
  const { workspaceOwner, identity, currentRole, accountEmail } = useUserRole();
  const [patients, setPatients] = useState<Patient[]>([]);
  const [orders, setOrders] = useState<LabOrder[]>([]);
  const [loincCatalog, setLoincCatalog] = useState<LoincTest[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  // Form Daftar Pasien Baru
  const [patientName, setPatientName] = useState('');
  const [birthDate, setBirthDate] = useState('1990-05-15');
  const [gender, setGender] = useState<Gender>('male');
  const [bloodType, setBloodType] = useState('O+');
  const [savingPatient, setSavingPatient] = useState(false);

  // Form Order Praktik
  const [selectedPatientId, setSelectedPatientId] = useState('');
  const [selectedLoinc, setSelectedLoinc] = useState('718-7');
  const [priority, setPriority] = useState<OrderPriority>('routine');
  const [clinicalNotes, setClinicalNotes] = useState('');
  const [savingOrder, setSavingOrder] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [syncingOrderId, setSyncingOrderId] = useState<string | null>(null);
  const [syncedMap, setSyncedMap] = useState<Record<string, string>>({});

  const applyWorkspacePayload = useCallback(
    (json: {
      patients?: Patient[];
      orders?: LabOrder[];
      loincCatalog?: LoincTest[];
    }) => {
      const nextPatients = json.patients ?? [];
      setPatients(nextPatients);
      setOrders(json.orders ?? []);
      setLoincCatalog(json.loincCatalog ?? []);
      setSelectedPatientId((prev) => prev || nextPatients[0]?.id || '');
    },
    []
  );

  const loadWorkspace = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await fetch(
        `/api/practice/workspace?owner=${encodeURIComponent(workspaceOwner)}`
      );
      const json = (await res.json()) as {
        patients?: Patient[];
        orders?: LabOrder[];
        loincCatalog?: LoincTest[];
        error?: string;
      };
      if (!res.ok) {
        setErrorMsg(json.error ?? 'Gagal memuat data praktik.');
        return;
      }
      applyWorkspacePayload(json);
    } catch {
      setErrorMsg('Kendala jaringan saat mengambil workspace praktik.');
    } finally {
      setLoading(false);
    }
  }, [workspaceOwner, applyWorkspacePayload]);

  useEffect(() => {
    let active = true;
    fetch(`/api/practice/workspace?owner=${encodeURIComponent(workspaceOwner)}`)
      .then(async (res) => ({
        ok: res.ok,
        json: (await res.json()) as {
          patients?: Patient[];
          orders?: LabOrder[];
          loincCatalog?: LoincTest[];
          error?: string;
        },
      }))
      .then(({ ok, json }) => {
        if (!active) return;
        if (!ok) {
          setErrorMsg(json.error ?? 'Gagal memuat data praktik.');
        } else {
          applyWorkspacePayload(json);
        }
      })
      .catch(() => {
        if (active) {
          setErrorMsg('Kendala jaringan saat mengambil workspace praktik.');
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [workspaceOwner, applyWorkspacePayload]);

  const handleCreatePatient = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingPatient(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const res = await fetch('/api/practice/workspace', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'create_patient',
          owner: workspaceOwner,
          actorName: identity.actorName,
          actorRole: currentRole,
          full_name: patientName,
          birth_date: birthDate,
          gender,
          blood_type: bloodType,
        }),
      });
      const json = (await res.json()) as { data?: Patient; error?: string };
      if (!res.ok || !json.data) {
        setErrorMsg(json.error ?? 'Gagal mendaftarkan pasien.');
        return;
      }
      setPatientName('');
      setSelectedPatientId(json.data.id);
      setStatusMsg(
        `Pasien ${json.data.full_name} (${json.data.mrn}) berhasil didaftarkan ke Supabase.`
      );
      await loadWorkspace();
    } finally {
      setSavingPatient(false);
    }
  };

  const handleCreateOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedPatientId) return;
    setSavingOrder(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const res = await fetch('/api/practice/workspace', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'create_order',
          owner: workspaceOwner,
          actorName: identity.actorName,
          actorRole: currentRole,
          patient_id: selectedPatientId,
          loinc_code: selectedLoinc,
          priority,
          clinical_notes: clinicalNotes,
        }),
      });
      const json = (await res.json()) as { data?: LabOrder; error?: string };
      if (!res.ok || !json.data) {
        setErrorMsg(json.error ?? 'Gagal membuat order praktik.');
        return;
      }
      setClinicalNotes('');
      setStatusMsg(
        `Order ${json.data.order_number} berhasil dibuat dan tersimpan di Supabase.`
      );
      await loadWorkspace();
    } finally {
      setSavingOrder(false);
    }
  };

  const handleSyncPracticeSatusehat = async (order: LabOrder) => {
    setSyncingOrderId(order.id);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const res = await fetch('/api/satusehat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          order,
          actorName: identity.actorName,
          actorRole: currentRole,
        }),
      });
      const json = (await res.json()) as {
        ok?: boolean;
        satusehatResourceId?: string;
        message?: string;
        error?: string;
      };
      if (!res.ok || !json.ok) {
        setErrorMsg(
          json.error ?? json.message ?? 'Gagal mengirim ke SATUSEHAT Sandbox.'
        );
        return;
      }
      setSyncedMap((prev) => ({
        ...prev,
        [order.id]: json.satusehatResourceId ?? '201 Created',
      }));
      setStatusMsg(
        json.message ??
          `Order ${order.order_number} berhasil terkirim ke SATUSEHAT Sandbox.`
      );
    } catch {
      setErrorMsg('Kendala jaringan saat mengirim ke SATUSEHAT.');
    } finally {
      setSyncingOrderId(null);
    }
  };

  const handleResetPractice = async () => {
    setResetting(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const res = await fetch(
        `/api/practice/workspace?owner=${encodeURIComponent(workspaceOwner)}`,
        { method: 'DELETE' }
      );
      if (res.ok) {
        setSelectedPatientId('');
        setStatusMsg('Seluruh data praktik akun Anda telah direset ke 0.');
        await loadWorkspace();
      }
    } finally {
      setResetting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[var(--text)]">
            Ruang Praktik Patologi (Mulai dari 0)
          </h1>
          <p className="text-sm text-[var(--text-muted)] mt-1">
            Workspace terisolasi milik <span className="font-mono">{accountEmail}</span> — data Mode Simulasi tetap aman tidak terganggu.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={loadWorkspace}
            className="h-10 px-3 rounded-[var(--radius-md)] border border-[var(--line)] bg-[var(--surface)] hover:bg-[var(--surface-2)] text-xs font-semibold text-[var(--text-secondary)] inline-flex items-center gap-1.5 cursor-pointer"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Muat Ulang
          </button>
          <button
            type="button"
            disabled={resetting}
            onClick={handleResetPractice}
            className="h-10 px-3 rounded-[var(--radius-md)] border border-[var(--danger-line)] bg-[var(--danger-soft)] text-xs font-semibold text-[var(--danger)] inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            {resetting ? 'Mereset...' : 'Reset ke 0'}
          </button>
        </div>
      </div>

      {errorMsg && (
        <div
          role="alert"
          className="rounded-[var(--radius-md)] border border-[var(--danger-line)] bg-[var(--danger-soft)] px-4 py-3 text-xs font-medium text-[var(--danger)]"
        >
          {errorMsg}
        </div>
      )}

      {statusMsg && (
        <div className="flex items-center gap-2 rounded-[var(--radius-md)] border border-[var(--accent-border)] bg-[var(--accent-soft)] px-4 py-3 text-xs font-medium text-[var(--accent)]">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>{statusMsg}</span>
        </div>
      )}

      {/* Ringkasan Angka Praktik */}
      <section className="grid grid-cols-2 sm:grid-cols-3 gap-4">
        <div className="card-elevated p-5">
          <p className="text-xs font-medium text-[var(--text-muted)]">
            Pasien terdaftar
          </p>
          <p className="text-3xl font-bold tabular-nums text-[var(--text)] mt-1">
            {patients.length}
          </p>
        </div>
        <div className="card-elevated p-5">
          <p className="text-xs font-medium text-[var(--text-muted)]">
            Order pemeriksaan
          </p>
          <p className="text-3xl font-bold tabular-nums text-[var(--text)] mt-1">
            {orders.length}
          </p>
        </div>
        <div className="card-elevated p-5 col-span-2 sm:col-span-1">
          <p className="text-xs font-medium text-[var(--text-muted)]">
            Status penyimpanan
          </p>
          <p className="text-sm font-semibold text-[var(--accent)] mt-2">
            Terhubung ke Supabase
          </p>
        </div>
      </section>

      {/* 2 Langkah Praktik: 1. Daftar Pasien -> 2. Buat Order CPOE */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
        <form
          onSubmit={handleCreatePatient}
          className="card-elevated p-6 space-y-4"
        >
          <div className="flex items-center gap-2 border-b border-[var(--line)] pb-3">
            <UserPlus className="h-4 w-4 text-[var(--accent)]" />
            <h2 className="text-base font-bold text-[var(--text)]">
              1. Registrasi Pasien Baru
            </h2>
          </div>

          <div>
            <label
              htmlFor="p-name"
              className="block text-xs font-semibold text-[var(--text-secondary)] mb-1.5"
            >
              Nama Lengkap Pasien
            </label>
            <input
              id="p-name"
              type="text"
              required
              placeholder="Contoh: Ahmad Fauzi"
              value={patientName}
              onChange={(e) => setPatientName(e.target.value)}
              className="w-full h-11 px-3 rounded-[var(--radius-md)] border border-[var(--line-strong)] bg-[var(--surface)] text-sm"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label
                htmlFor="p-dob"
                className="block text-xs font-semibold text-[var(--text-secondary)] mb-1.5"
              >
                Tanggal Lahir
              </label>
              <input
                id="p-dob"
                type="date"
                required
                value={birthDate}
                onChange={(e) => setBirthDate(e.target.value)}
                className="w-full h-11 px-3 rounded-[var(--radius-md)] border border-[var(--line-strong)] bg-[var(--surface)] text-sm"
              />
            </div>

            <div>
              <label
                htmlFor="p-gender"
                className="block text-xs font-semibold text-[var(--text-secondary)] mb-1.5"
              >
                Jenis Kelamin
              </label>
              <select
                id="p-gender"
                value={gender}
                onChange={(e) => setGender(e.target.value as Gender)}
                className="w-full h-11 px-3 rounded-[var(--radius-md)] border border-[var(--line-strong)] bg-[var(--surface)] text-sm"
              >
                <option value="male">Laki-laki</option>
                <option value="female">Perempuan</option>
              </select>
            </div>

            <div>
              <label
                htmlFor="p-blood"
                className="block text-xs font-semibold text-[var(--text-secondary)] mb-1.5"
              >
                Gol. Darah
              </label>
              <select
                id="p-blood"
                value={bloodType}
                onChange={(e) => setBloodType(e.target.value)}
                className="w-full h-11 px-3 rounded-[var(--radius-md)] border border-[var(--line-strong)] bg-[var(--surface)] text-sm"
              >
                {['O+', 'O-', 'A+', 'A-', 'B+', 'B-', 'AB+', 'AB-'].map((bt) => (
                  <option key={bt} value={bt}>
                    {bt}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <button
            type="submit"
            disabled={savingPatient}
            className="h-11 px-4 rounded-[var(--radius-md)] bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-ink)] text-sm font-semibold cursor-pointer disabled:opacity-60"
          >
            {savingPatient ? 'Menyimpan...' : 'Daftarkan Pasien Baru'}
          </button>
        </form>

        <form
          onSubmit={handleCreateOrder}
          className="card-elevated p-6 space-y-4"
        >
          <div className="flex items-center gap-2 border-b border-[var(--line)] pb-3">
            <ClipboardPlus className="h-4 w-4 text-[var(--accent)]" />
            <h2 className="text-base font-bold text-[var(--text)]">
              2. Buat Order Pemeriksaan Patologi
            </h2>
          </div>

          <div>
            <label
              htmlFor="o-patient"
              className="block text-xs font-semibold text-[var(--text-secondary)] mb-1.5"
            >
              Pilih Pasien Praktik Anda
            </label>
            <select
              id="o-patient"
              value={selectedPatientId}
              onChange={(e) => setSelectedPatientId(e.target.value)}
              disabled={patients.length === 0}
              className="w-full h-11 px-3 rounded-[var(--radius-md)] border border-[var(--line-strong)] bg-[var(--surface)] text-sm disabled:opacity-60"
            >
              {patients.length === 0 ? (
                <option value="">Daftarkan pasien dulu di formulir kiri</option>
              ) : (
                patients.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.mrn} — {p.full_name}
                  </option>
                ))
              )}
            </select>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label
                htmlFor="o-loinc"
                className="block text-xs font-semibold text-[var(--text-secondary)] mb-1.5"
              >
                Pemeriksaan (LOINC)
              </label>
              <select
                id="o-loinc"
                value={selectedLoinc}
                onChange={(e) => setSelectedLoinc(e.target.value)}
                className="w-full h-11 px-3 rounded-[var(--radius-md)] border border-[var(--line-strong)] bg-[var(--surface)] text-sm"
              >
                {loincCatalog.map((item) => (
                  <option key={item.code} value={item.code}>
                    {item.code} — {item.test_name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="o-priority"
                className="block text-xs font-semibold text-[var(--text-secondary)] mb-1.5"
              >
                Prioritas Klinis
              </label>
              <select
                id="o-priority"
                value={priority}
                onChange={(e) => setPriority(e.target.value as OrderPriority)}
                className="w-full h-11 px-3 rounded-[var(--radius-md)] border border-[var(--line-strong)] bg-[var(--surface)] text-sm"
              >
                <option value="routine">Routine (SLA 4 jam)</option>
                <option value="urgent">Urgent (SLA 2 jam)</option>
                <option value="stat">STAT / Cito (SLA 60 mnt)</option>
              </select>
            </div>
          </div>

          <div>
            <label
              htmlFor="o-notes"
              className="block text-xs font-semibold text-[var(--text-secondary)] mb-1.5"
            >
              Catatan Klinis
            </label>
            <input
              id="o-notes"
              type="text"
              placeholder="Indikasi pemeriksaan atau diagnosis kerja..."
              value={clinicalNotes}
              onChange={(e) => setClinicalNotes(e.target.value)}
              className="w-full h-11 px-3 rounded-[var(--radius-md)] border border-[var(--line-strong)] bg-[var(--surface)] text-sm"
            />
          </div>

          <button
            type="submit"
            disabled={savingOrder || patients.length === 0}
            className="h-11 px-4 rounded-[var(--radius-md)] bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-ink)] text-sm font-semibold cursor-pointer disabled:opacity-50"
          >
            {savingOrder ? 'Mengirim...' : 'Kirim Order ke LIS'}
          </button>
        </form>
      </div>

      {/* Daftar Order Praktik */}
      <div className="card-elevated overflow-hidden">
        <div className="px-5 py-3.5 border-b border-[var(--line)] flex items-center justify-between">
          <h2 className="text-sm font-bold text-[var(--text)]">
            Antrean Pemeriksaan Praktik Anda ({orders.length})
          </h2>
          {loading && (
            <span className="text-xs text-[var(--text-muted)]">Memuat...</span>
          )}
        </div>
        {orders.length === 0 ? (
          <div className="p-8 text-center text-xs text-[var(--text-muted)]">
            Belum ada order pemeriksaan. Mulai dengan mendaftarkan pasien baru di atas, lalu kirim order ke LIS.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="border-b border-[var(--line)] bg-[var(--bg)] text-xs font-medium text-[var(--text-muted)]">
                  <th className="py-3 px-4">Order &amp; Pasien</th>
                  <th className="py-3 px-4">Pemeriksaan (LOINC)</th>
                  <th className="py-3 px-4">Prioritas</th>
                  <th className="py-3 px-4">Waktu</th>
                  <th className="py-3 px-4 text-right">SATUSEHAT</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--line)]">
                {orders.map((order) => (
                  <tr key={order.id}>
                    <td className="py-3 px-4">
                      <p className="font-mono text-xs font-semibold text-[var(--accent)]">
                        {order.order_number}
                      </p>
                      <p className="font-semibold text-[var(--text)]">
                        {order.patient?.full_name ?? '-'} (
                        <span className="font-mono text-xs">
                          {order.patient?.mrn ?? '-'}
                        </span>
                        )
                      </p>
                    </td>
                    <td className="py-3 px-4">
                      <p className="font-medium text-[var(--text)]">
                        {order.loinc_test?.test_name ?? order.loinc_code}
                      </p>
                      <p className="font-mono text-xs text-[var(--text-muted)]">
                        LOINC {order.loinc_code}
                      </p>
                    </td>
                    <td className="py-3 px-4 capitalize text-xs font-semibold">
                      {order.priority}
                    </td>
                    <td className="py-3 px-4 font-mono text-xs text-[var(--text-muted)]">
                      {formatDateTime(order.created_at)}
                    </td>
                    <td className="py-3 px-4 text-right">
                      {syncedMap[order.id] ? (
                        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-[var(--radius-sm)] bg-[var(--accent-soft)] text-[var(--accent)] border border-[var(--accent-border)] text-xs font-semibold">
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          201 Terkirim
                        </span>
                      ) : (
                        <button
                          type="button"
                          disabled={syncingOrderId === order.id}
                          onClick={() => handleSyncPracticeSatusehat(order)}
                          className="h-9 px-3 rounded-[var(--radius-md)] bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-ink)] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                        >
                          <Send className="h-3.5 w-3.5" />
                          {syncingOrderId === order.id
                            ? 'Mengirim...'
                            : 'Kirim ke SATUSEHAT'}
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
