import React, { useEffect, useMemo, useState } from 'react';
import { AlertCircle, CheckCircle2, Download, FileSpreadsheet, Upload, X } from 'lucide-react';
import { apiRequest, ApiError } from '../../lib/api.ts';
import { CSV_TEMPLATE_HEADERS, parseCsvText } from '../../lib/csvUtils.ts';
import type {
  CsvImportJobRecord,
  CsvImportPreviewRow,
  PlayerDraftBatch,
} from '../../types/domain.ts';

const TARGET_FIELDS = CSV_TEMPLATE_HEADERS;

export interface ImportPersistenceResult {
  mode: 'supabase' | 'local-file' | 'memory';
  saved: boolean;
  count: number;
  error?: string;
}

export function AdminImportExportModal({
  onClose,
  onImported,
}: {
  onClose: () => void;
  onImported: (job: CsvImportJobRecord, persistence?: ImportPersistenceResult) => void;
}) {
  const [fileName, setFileName] = useState('players_import.csv');
  const [csvText, setCsvText] = useState('');
  const [columnMapping, setColumnMapping] = useState<Record<string, string>>({});
  const [batches, setBatches] = useState<PlayerDraftBatch[]>([]);
  const [selectedBatchId, setSelectedBatchId] = useState<string>('');

  const [preview, setPreview] = useState<{
    headers: string[];
    rows: CsvImportPreviewRow[];
    summary: { total: number; valid: number; duplicates: number; errors: number };
  } | null>(null);
  const [loadingPreview, setLoadingPreview] = useState(false);
  const [committing, setCommitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    apiRequest<{ batches: PlayerDraftBatch[] }>('/api/admin/draft-batches')
      .then((res) => setBatches(res.batches.filter((b) => b.status !== 'archived')))
      .catch(() => undefined);
  }, []);

  const parsedHeaders = useMemo(() => {
    if (!csvText.trim()) return [];
    return parseCsvText(csvText).headers;
  }, [csvText]);

  useEffect(() => {
    if (parsedHeaders.length === 0) return;
    setColumnMapping((prev) => {
      const next = { ...prev };
      for (const target of TARGET_FIELDS) {
        if (!next[target]) {
          const exact = parsedHeaders.find((h) => h.toLowerCase() === target.toLowerCase());
          if (exact) next[target] = exact;
        }
      }
      return next;
    });
  }, [parsedHeaders]);

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setFileName(file.name);
    setPreview(null);
    setErrorMsg(null);
    const reader = new FileReader();
    reader.onload = () => setCsvText(String(reader.result ?? ''));
    reader.onerror = () => setErrorMsg('Unable to read the selected CSV file.');
    reader.readAsText(file);
    e.target.value = '';
  };

  const handleDownloadTemplate = async () => {
    try {
      const res = await fetch('/api/admin/players/import/template', { credentials: 'include' });
      if (!res.ok) throw new Error('Template download failed');
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'cricket_auction_arena_player_template.csv';
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch {
      setErrorMsg('Unable to download CSV sample template.');
    }
  };

  const handleRunPreview = async () => {
    setErrorMsg(null);
    if (!csvText.trim()) {
      setErrorMsg('Upload a CSV file or paste CSV data first.');
      return;
    }
    setLoadingPreview(true);
    try {
      const res = await apiRequest<{
        headers: string[];
        rows: CsvImportPreviewRow[];
        summary: { total: number; valid: number; duplicates: number; errors: number };
      }>('/api/admin/players/import/preview', {
        method: 'POST',
        body: { csvText, columnMapping },
      });
      setPreview(res);
    } catch (err) {
      setErrorMsg(err instanceof ApiError ? err.message : 'Unable to preview CSV import.');
    } finally {
      setLoadingPreview(false);
    }
  };

  const handleCommit = async () => {
    setErrorMsg(null);
    setCommitting(true);
    try {
      const res = await apiRequest<{
        job: CsvImportJobRecord;
        createdIds: string[];
        persistence?: ImportPersistenceResult;
      }>(
        '/api/admin/players/import/commit',
        {
          method: 'POST',
          body: {
            fileName,
            csvText,
            columnMapping,
            batchId: selectedBatchId || null,
          },
        },
      );
      onImported(res.job, res.persistence);
    } catch (err) {
      setErrorMsg(err instanceof ApiError ? err.message : 'Unable to import players.');
    } finally {
      setCommitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-[#0B1B33]/85 flex items-center justify-center p-3 sm:p-6">
      <div className="bg-[#101F36] border border-[#293852] text-white w-full max-w-5xl max-h-[92vh] flex flex-col shadow-2xl">
        <div className="px-5 py-4 border-b border-[#1F3352] bg-[#0B1B33] flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <FileSpreadsheet className="w-5 h-5 text-[#D4AF37]" aria-hidden="true" />
            <div>
              <p className="font-display-sans text-[11px] uppercase tracking-widest text-[#D4AF37] font-semibold">
                Bulk Data Pipeline
              </p>
              <h2 className="font-editorial text-xl font-bold text-white">
                CSV Player Import Wizard
              </h2>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close CSV import modal"
            className="p-2 text-slate-400 hover:text-white cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 sm:p-6 space-y-6">
          <div className="bg-[#0B1B33] border border-[#1F3352] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="text-xs text-slate-300 leading-relaxed">
              <p className="font-display-sans font-semibold text-white">
                Safe Draft-Only Ingestion Policy
              </p>
              <p className="mt-0.5 text-slate-400">
                Imported players are always created as <span className="text-[#D4AF37] font-semibold">draft</span> records and never auto-published to the live game.
              </p>
            </div>
            <button
              type="button"
              onClick={() => void handleDownloadTemplate()}
              className="inline-flex items-center gap-2 border border-[#D4AF37] text-[#D4AF37] hover:bg-[#D4AF37] hover:text-[#0B1B33] font-display-sans font-bold text-xs px-3.5 py-2 shrink-0 cursor-pointer transition-colors"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Sample CSV Template</span>
            </button>
          </div>

          {errorMsg && (
            <div className="bg-red-950/60 border border-[#EF4444]/50 px-4 py-3 text-xs text-red-200 flex items-center gap-2">
              <AlertCircle className="w-4 h-4 text-[#EF4444] shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}

          {/* Step 1: Upload or Paste CSV */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            <div className="lg:col-span-7 space-y-3">
              <div className="flex items-center justify-between">
                <label className="text-xs font-display-sans font-semibold text-white">
                  1. Upload or Paste CSV Content
                </label>
                <label className="inline-flex items-center gap-1.5 bg-[#1E40AF] hover:bg-[#1E3A8A] text-white text-xs font-display-sans font-semibold px-3 py-1.5 cursor-pointer">
                  <Upload className="w-3.5 h-3.5" />
                  <span>Choose .CSV File</span>
                  <input type="file" accept=".csv,text/csv" onChange={handleFileUpload} className="sr-only" />
                </label>
              </div>
              <textarea
                rows={7}
                value={csvText}
                onChange={(e) => {
                  setCsvText(e.target.value);
                  setPreview(null);
                }}
                placeholder="Paste CSV rows with header row (full_name,display_name,date_of_birth,nationality,primary_role,...)"
                className="w-full bg-[#0B1B33] border border-[#293852] focus:border-[#D4AF37] focus:outline-none p-3 text-xs font-mono-data text-slate-200"
              />
            </div>

            <div className="lg:col-span-5 space-y-4">
              <div>
                <label className="block text-xs font-display-sans font-semibold text-white mb-1.5">
                  2. Stage into Draft Batch (Optional)
                </label>
                <select
                  value={selectedBatchId}
                  onChange={(e) => setSelectedBatchId(e.target.value)}
                  className="w-full bg-[#0B1B33] border border-[#293852] focus:border-[#D4AF37] focus:outline-none px-3 py-2 text-xs text-white"
                >
                  <option value="">Standalone Drafts (No Batch)</option>
                  {batches.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.batchCode} · {b.batchName}
                    </option>
                  ))}
                </select>
              </div>

              {parsedHeaders.length > 0 && (
                <div className="bg-[#0B1B33] border border-[#1F3352] p-3.5 space-y-2.5">
                  <p className="text-xs font-display-sans font-semibold text-[#D4AF37]">
                    Column Mapping (Detected {parsedHeaders.length} CSV columns)
                  </p>
                  <div className="max-h-40 overflow-y-auto space-y-2 pr-1">
                    {(['full_name', 'display_name', 'date_of_birth', 'nationality', 'primary_role', 'secondary_role', 'batting_hand', 'bowling_arm', 'bowling_style', 'base_price_amount', 'base_price_currency', 'player_tier', 'overseas_classification'] as const).map(
                      (field) => (
                        <div key={field} className="flex items-center justify-between gap-2 text-xs">
                          <span className="font-mono-data text-slate-300">{field}</span>
                          <select
                            value={columnMapping[field] ?? ''}
                            onChange={(e) => {
                              setColumnMapping((prev) => ({ ...prev, [field]: e.target.value }));
                              setPreview(null);
                            }}
                            className="w-44 bg-[#101F36] border border-[#293852] px-2 py-1 text-xs text-white"
                          >
                            <option value="">Auto ({field})</option>
                            {parsedHeaders.map((h) => (
                              <option key={h} value={h}>
                                {h}
                              </option>
                            ))}
                          </select>
                        </div>
                      ),
                    )}
                  </div>
                </div>
              )}

              <button
                type="button"
                disabled={loadingPreview || !csvText.trim()}
                onClick={() => void handleRunPreview()}
                className="w-full bg-[#1E40AF] hover:bg-[#1E3A8A] disabled:opacity-40 text-white font-display-sans font-bold text-xs py-2.5 cursor-pointer"
              >
                {loadingPreview ? 'Validating Rows...' : 'Validate & Preview Import'}
              </button>
            </div>
          </div>

          {/* Step 2: Validation & Duplicate Preview Table */}
          {preview && (
            <div className="space-y-4 border-t border-[#1F3352] pt-5">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="bg-[#0B1B33] border border-[#1F3352] p-3">
                  <p className="text-[11px] text-slate-400">Total Rows</p>
                  <p className="text-xl font-display-sans font-bold text-white tabular-nums">
                    {preview.summary.total}
                  </p>
                </div>
                <div className="bg-[#0B1B33] border border-[#16A34A]/40 p-3">
                  <p className="text-[11px] text-emerald-300">Valid Ready</p>
                  <p className="text-xl font-display-sans font-bold text-emerald-300 tabular-nums">
                    {preview.summary.valid}
                  </p>
                </div>
                <div className="bg-[#0B1B33] border border-[#F59E0B]/40 p-3">
                  <p className="text-[11px] text-amber-300">Duplicates Skipped</p>
                  <p className="text-xl font-display-sans font-bold text-amber-300 tabular-nums">
                    {preview.summary.duplicates}
                  </p>
                </div>
                <div className="bg-[#0B1B33] border border-[#EF4444]/40 p-3">
                  <p className="text-[11px] text-red-300">Validation Errors</p>
                  <p className="text-xl font-display-sans font-bold text-red-300 tabular-nums">
                    {preview.summary.errors}
                  </p>
                </div>
              </div>

              <div className="border border-[#1F3352] bg-[#0B1B33] overflow-x-auto max-h-64">
                <table className="w-full text-left text-xs">
                  <thead className="sticky top-0 bg-[#0B1B33] border-b border-[#1F3352] text-slate-400 uppercase font-display-sans">
                    <tr>
                      <th className="p-3">Row</th>
                      <th className="p-3">Player</th>
                      <th className="p-3">Country · Role</th>
                      <th className="p-3">Tier · Base Price</th>
                      <th className="p-3">Validation Result</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#1F3352]">
                    {preview.rows.map((r) => (
                      <tr key={r.rowNumber}>
                        <td className="p-3 font-mono-data text-slate-400">{r.rowNumber}</td>
                        <td className="p-3">
                          <p className="font-semibold text-white">{r.mapped.fullName || '—'}</p>
                          <p className="text-[11px] text-slate-400">{r.mapped.dateOfBirth || 'No DOB'}</p>
                        </td>
                        <td className="p-3 text-slate-300">
                          {r.mapped.nationality || '—'} · {r.mapped.primaryRole}
                        </td>
                        <td className="p-3 font-mono-data text-slate-300">
                          {r.mapped.playerTier} · {r.mapped.basePriceCurrency} {r.mapped.basePriceAmount.toLocaleString()}
                        </td>
                        <td className="p-3">
                          {r.status === 'valid' ? (
                            <span className="inline-flex items-center gap-1 text-emerald-300 font-display-sans font-semibold">
                              <CheckCircle2 className="w-3.5 h-3.5" /> Valid Draft
                            </span>
                          ) : r.status === 'duplicate' ? (
                            <span className="text-amber-300">{r.duplicateReason}</span>
                          ) : (
                            <span className="text-red-300">{r.errors.join('; ')}</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>

        <div className="px-5 py-3.5 border-t border-[#1F3352] bg-[#0B1B33] flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={onClose}
            className="border border-[#293852] hover:border-white text-slate-300 text-xs font-display-sans font-semibold px-4 py-2 cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={!preview || preview.summary.valid === 0 || committing}
            onClick={() => void handleCommit()}
            className="bg-[#D4AF37] hover:bg-[#B89122] disabled:opacity-40 text-[#0B1B33] font-display-sans font-bold text-xs px-5 py-2.5 cursor-pointer"
          >
            {committing
              ? 'Importing Drafts...'
              : preview
                ? `Import ${preview.summary.valid} Valid Player(s) as Draft`
                : 'Validate CSV to Import'}
          </button>
        </div>
      </div>
    </div>
  );
}
