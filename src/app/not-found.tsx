import Link from 'next/link';
import { ArrowLeft, FileSearch } from 'lucide-react';

export default function NotFound() {
  return (
    <div className="min-h-[60vh] flex items-center justify-center px-4">
      <div className="card-elevated max-w-md w-full p-6 text-center space-y-4">
        <div className="mx-auto h-11 w-11 rounded-[var(--radius-md)] border border-[var(--line)] bg-[var(--surface-2)] flex items-center justify-center text-[var(--text-secondary)]">
          <FileSearch className="h-5 w-5" />
        </div>
        <div className="space-y-1.5">
          <p className="font-mono text-xs font-semibold text-[var(--text-muted)]">
            HTTP 404
          </p>
          <h1 className="text-xl font-bold text-[var(--text)]">
            Halaman tidak ditemukan
          </h1>
          <p className="text-sm text-[var(--text-muted)]">
            Rute atau dokumen pemeriksaan yang Anda cari tidak tersedia di SIMRS Patologi.
          </p>
        </div>
        <Link
          href="/"
          className="inline-flex items-center justify-center gap-2 h-11 px-4 rounded-[var(--radius-md)] bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-ink)] text-sm font-semibold"
        >
          <ArrowLeft className="h-4 w-4" />
          Kembali ke Ringkasan Patologi
        </Link>
      </div>
    </div>
  );
}
