import React, { useRef, useState } from 'react';
import { X, Upload, Download, CheckCircle2, AlertTriangle, XCircle } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { CsvImportSummary } from '../types/finance';
import {
  SAMPLE_CSV_CONTENT,
  exportRejectedRowsToCsv,
  parseAndValidateTransactionsCsv,
  triggerFileDownload,
} from '../utils/csvUtils';
import { Amount } from './Amount';
import { useAnimatedPresence } from '../hooks/useAnimatedPresence';
import { MOTION_DURATION } from '../utils/motion';

export function CsvImportModal() {
  const { csvModalOpen, setCsvModalOpen, dataset, importTransactionsBatch, effectiveReducedMotion, t } = useApp();
  const [summary, setSummary] = useState<CsvImportSummary | null>(null);
  const [dragActive, setDragActive] = useState(false);
  const [fileName, setFileName] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);
  const { shouldRender, isClosing } = useAnimatedPresence(
    csvModalOpen,
    MOTION_DURATION.modal,
    effectiveReducedMotion
  );

  if (!shouldRender) return null;

  const processFile = async (file: File) => {
    const text = await file.text();
    setFileName(file.name);
    const result = parseAndValidateTransactionsCsv(text, dataset.transactions, dataset.customCategories);
    setSummary(result);
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setDragActive(false);
    const file = e.dataTransfer.files?.[0];
    if (file) processFile(file);
  };

  const handleConfirmImport = () => {
    if (!summary) return;
    const validTxs = summary.rows.filter((r) => r.status === 'import' && r.parsed).map((r) => r.parsed!);
    importTransactionsBatch(validTxs);
    setSummary(null);
    setFileName(null);
    setCsvModalOpen(false);
  };

  const close = () => {
    setCsvModalOpen(false);
    setSummary(null);
    setFileName(null);
  };

  return (
    <div
      className={`fixed inset-0 z-50 bg-[#151125]/46 backdrop-blur-[3px] flex items-end md:items-center justify-center md:p-4 ${
        isClosing ? 'sw-anim-backdrop-out pointer-events-none' : 'sw-anim-backdrop-in'
      }`}
      onClick={close}
      role="dialog"
      aria-modal="true"
      aria-label={t('importCsv')}
    >
      <div
        className={`w-full md:max-w-3xl sw-glass-float rounded-t-3xl md:rounded-3xl max-h-[90dvh] flex flex-col overflow-hidden ${
          isClosing ? 'sw-anim-modal-out' : 'sw-anim-modal-in'
        }`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-6 py-4 border-b border-[#24163D]/10 dark:border-white/10">
          <div className="min-w-0 pr-3">
            <h2 className="text-lg font-bold text-[#24163D] dark:text-[#F8F6FF]">{t('importCsv')}</h2>
            <p className="text-xs text-[#5B4978] dark:text-[#C8BDE0] truncate">
              <code className="font-mono">date,type,category,amount,note</code>
            </p>
          </div>
          <button
            type="button"
            onClick={close}
            aria-label={t('close')}
            className="min-w-[44px] min-h-[44px] inline-flex items-center justify-center rounded-xl text-[#5B4978] dark:text-[#C8BDE0] hover:bg-[#7045D9]/10 shrink-0"
          >
            <X size={20} />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 sm:p-6 space-y-5">
          {!summary ? (
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setDragActive(true);
              }}
              onDragLeave={() => setDragActive(false)}
              onDrop={handleDrop}
              className={`rounded-2xl border-2 border-dashed p-8 sm:p-10 text-center transition-colors ${
                dragActive
                  ? 'border-[#7045D9] bg-[#7045D9]/10'
                  : 'border-[#7045D9]/30 dark:border-[#B99AFF]/30 hover:border-[#7045D9]'
              }`}
            >
              <Upload size={32} className="mx-auto text-[#7045D9] dark:text-[#B99AFF] mb-3" aria-hidden="true" />
              <p className="text-sm font-semibold text-[#24163D] dark:text-[#F8F6FF]">
                {t('importCsv')}
              </p>
              <p className="text-xs text-[#5B4978] dark:text-[#C8BDE0] mt-1 mb-5">
                {t('csvHelpText', 'UTF-8, quoted notes, duplicate detection, and strict calendar date validation.')}
              </p>
              <input
                ref={fileRef}
                type="file"
                accept=".csv,text/csv"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) processFile(file);
                }}
              />
              <div className="flex flex-wrap items-center justify-center gap-3">
                <button
                  type="button"
                  onClick={() => fileRef.current?.click()}
                  className="sw-btn-primary px-5 py-2.5 rounded-xl text-sm font-semibold min-h-[44px]"
                >
                  {t('importCsv')}
                </button>
                <button
                  type="button"
                  onClick={() => triggerFileDownload(SAMPLE_CSV_CONTENT, 'spendwise-sample.csv')}
                  className="sw-btn-ghost inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl text-sm font-semibold min-h-[44px]"
                >
                  <Download size={15} aria-hidden="true" />
                  <span>{t('sampleCsv')}</span>
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <SummaryStat label={t('csvStatProcessed', 'Processed')} value={summary.totalProcessed} tone="slate" />
                <SummaryStat label={t('csvStatReady', 'Ready')} value={summary.imported} tone="emerald" />
                <SummaryStat label={t('csvStatDuplicates', 'Duplicates')} value={summary.skippedDuplicates} tone="amber" />
                <SummaryStat label={t('csvStatRejected', 'Rejected')} value={summary.rejected} tone="red" />
              </div>

              <div className="text-xs text-[#5B4978] dark:text-[#C8BDE0] flex items-center justify-between flex-wrap gap-2">
                <span>
                  {t('csvFileLabel', 'File')}: <strong className="text-[#24163D] dark:text-[#F8F6FF]">{fileName}</strong>
                </span>
                {summary.rejected > 0 && (
                  <button
                    type="button"
                    onClick={() => triggerFileDownload(exportRejectedRowsToCsv(summary), 'spendwise-rejected-rows.csv')}
                    className="inline-flex items-center gap-1 text-red-700 dark:text-red-400 font-semibold hover:underline min-h-[44px] px-2"
                  >
                    <Download size={14} aria-hidden="true" />
                    <span>{t('csvDownloadRejected', 'Download rejected')}</span>
                  </button>
                )}
              </div>

              <div className="rounded-2xl border border-[#24163D]/10 dark:border-white/10 overflow-x-auto max-h-72">
                <table className="w-full text-left text-xs">
                  <thead className="bg-[#7045D9]/[0.06] dark:bg-white/5 text-[#5B4978] dark:text-[#C8BDE0] sticky top-0">
                    <tr>
                      <th className="px-3 py-2 font-semibold">#</th>
                      <th className="px-3 py-2 font-semibold">{t('csvColStatus', 'Status')}</th>
                      <th className="px-3 py-2 font-semibold">{t('date')}</th>
                      <th className="px-3 py-2 font-semibold">{t('type')}</th>
                      <th className="px-3 py-2 font-semibold">{t('category')}</th>
                      <th className="px-3 py-2 font-semibold text-right">{t('amount')}</th>
                      <th className="px-3 py-2 font-semibold">{t('note')}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#24163D]/10 dark:divide-white/10">
                    {summary.rows.slice(0, 60).map((r) => (
                      <tr key={r.rowNumber}>
                        <td className="px-3 py-2 tabular-nums text-[#5B4978] dark:text-[#C8BDE0]">{r.rowNumber}</td>
                        <td className="px-3 py-2">
                          <span className="inline-flex items-center gap-1 font-semibold">
                            {r.status === 'import' && <CheckCircle2 size={13} className="text-emerald-700 dark:text-emerald-400" />}
                            {r.status === 'duplicate' && <AlertTriangle size={13} className="text-amber-700 dark:text-amber-300" />}
                            {r.status === 'rejected' && <XCircle size={13} className="text-red-700 dark:text-red-400" />}
                            <span>{t(`csvStatus_${r.status}`, r.status)}</span>
                          </span>
                        </td>
                        <td className="px-3 py-2 tabular-nums">{r.raw.date}</td>
                        <td className="px-3 py-2">{r.raw.type ? t(r.raw.type.toLowerCase(), r.raw.type) : ''}</td>
                        <td className="px-3 py-2">{r.raw.category}</td>
                        <td className="px-3 py-2 text-right tabular-nums">
                          {r.parsed ? <Amount minor={r.parsed.amountMinor} /> : r.raw.amount}
                        </td>
                        <td className="px-3 py-2 text-[#5B4978] dark:text-[#C8BDE0] max-w-[200px] truncate">
                          {r.reason || r.raw.note}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>

        <div className="px-6 py-4 border-t border-[#24163D]/10 dark:border-white/10 flex flex-wrap items-center justify-end gap-2.5">
          {summary && (
            <button
              type="button"
              onClick={() => {
                setSummary(null);
                setFileName(null);
              }}
              className="sw-btn-ghost px-4 py-2.5 rounded-xl text-sm font-semibold min-h-[44px]"
            >
              {t('reset')}
            </button>
          )}
          <button
            type="button"
            onClick={close}
            className="sw-btn-ghost px-4 py-2.5 rounded-xl text-sm font-semibold min-h-[44px]"
          >
            {t('cancel')}
          </button>
          {summary && summary.imported > 0 && (
            <button
              type="button"
              onClick={handleConfirmImport}
              className="sw-btn-primary px-5 py-2.5 rounded-xl text-sm font-semibold min-h-[44px]"
            >
              {t('importCsv')} ({summary.imported})
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

function SummaryStat({
  label,
  value,
  tone,
}: {
  label: string;
  value: number;
  tone: 'slate' | 'emerald' | 'amber' | 'red';
}) {
  const color =
    tone === 'emerald'
      ? 'text-emerald-700 dark:text-emerald-400'
      : tone === 'amber'
      ? 'text-amber-700 dark:text-amber-300'
      : tone === 'red'
      ? 'text-red-700 dark:text-red-400'
      : 'text-[#24163D] dark:text-[#F8F6FF]';
  return (
    <div className="rounded-2xl bg-[#7045D9]/[0.06] dark:bg-white/5 px-4 py-3">
      <div className="text-xs text-[#5B4978] dark:text-[#C8BDE0]">{label}</div>
      <div className={`text-2xl font-bold tabular-nums mt-0.5 ${color}`}>{value}</div>
    </div>
  );
}
