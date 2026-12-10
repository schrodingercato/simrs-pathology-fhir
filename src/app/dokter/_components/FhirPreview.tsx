'use client';

import React, { useMemo, useState } from 'react';
import { Braces, Check, ChevronDown, Copy } from 'lucide-react';
import { cn } from '@/lib/utils';
import { buildDraftServiceRequest } from '../_lib/fhir';
import type { OrderDraft } from '../_lib/types';

/**
 * Panel pratinjau JSON HL7 FHIR R4 ServiceRequest dari draf order,
 * berguna untuk edukasi interoperabilitas & verifikasi coding LOINC/SNOMED.
 */
export function FhirPreview({
  draft,
  doctorName,
}: {
  draft: OrderDraft;
  doctorName: string;
}) {
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState(false);

  const json = useMemo(() => {
    if (!draft.patient || !draft.test) return null;
    return JSON.stringify(
      buildDraftServiceRequest({
        patient: draft.patient,
        test: draft.test,
        priority: draft.priority,
        doctorName,
        clinicalNotes: draft.clinicalNotes,
        diagnosisCode: draft.diagnosisCode,
      }),
      null,
      2
    );
  }, [draft, doctorName]);

  const handleCopy = async () => {
    if (!json) return;
    try {
      await navigator.clipboard.writeText(json);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    } catch {
      setCopied(false);
    }
  };

  return (
    <div className="card-elevated overflow-hidden">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="w-full px-5 py-3.5 flex items-center justify-between gap-3 cursor-pointer hover:bg-[var(--color-paper)]"
      >
        <span className="flex items-center gap-2 text-sm font-bold text-[var(--color-ink)]">
          <Braces className="h-4 w-4 text-[var(--color-accent)]" />
          Pratinjau FHIR R4 ServiceRequest
        </span>
        <ChevronDown
          className={cn(
            'h-4 w-4 text-[var(--color-muted)] transition-transform',
            open && 'rotate-180'
          )}
        />
      </button>
      {open && (
        <div className="border-t border-[var(--color-rule)]">
          {json ? (
            <div className="relative">
              <button
                type="button"
                onClick={handleCopy}
                className="absolute right-3 top-3 h-7 px-2 rounded-md bg-slate-800 text-slate-200 text-[11px] inline-flex items-center gap-1 cursor-pointer hover:bg-slate-700"
              >
                {copied ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                {copied ? 'Tersalin' : 'Salin'}
              </button>
              <pre className="max-h-80 overflow-auto bg-slate-900 text-emerald-200 text-[11px] leading-relaxed font-mono p-4">
                {json}
              </pre>
            </div>
          ) : (
            <p className="px-5 py-4 text-xs text-[var(--color-muted)]">
              Pilih pasien dan pemeriksaan untuk melihat struktur ServiceRequest.
            </p>
          )}
        </div>
      )}
    </div>
  );
}
