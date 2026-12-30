import React, { useEffect, useRef, useState } from 'react';
import { X, Mic, MicOff, Wand2 } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { CategoryId, PaymentMethod, TransactionType } from '../types/finance';
import { EXPENSE_CATEGORY_IDS, PAYMENT_METHODS, resolveCategoryMeta } from '../utils/categories';
import { parseAmountToMinor, minorToMajorString } from '../utils/money';
import { isValidLocalDate } from '../utils/dateUtils';
import { parseNaturalLanguageEntry } from '../utils/nlpParser';
import { useAnimatedPresence } from '../hooks/useAnimatedPresence';
import { MOTION_DURATION } from '../utils/motion';

interface SpeechRecognitionInstance {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  start: () => void;
  stop: () => void;
  onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
}

export function TransactionModal() {
  const {
    txModalOpen,
    txModalInitial,
    closeTransactionModal,
    addTransaction,
    updateTransaction,
    deleteTransactions,
    dataset,
    effectiveToday,
    preferences,
    effectiveReducedMotion,
    pushToast,
    t,
  } = useApp();

  const { shouldRender, isClosing } = useAnimatedPresence(
    txModalOpen,
    MOTION_DURATION.sheet,
    effectiveReducedMotion
  );

  const isEditing = Boolean(txModalInitial && txModalInitial.id);
  const isLinkedPayment = Boolean(isEditing && txModalInitial?.occurrenceId);

  const [type, setType] = useState<TransactionType>('expense');
  const [unlinkFromPlan, setUnlinkFromPlan] = useState(false);
  const [amountStr, setAmountStr] = useState('');
  const [date, setDate] = useState(effectiveToday);
  const [category, setCategory] = useState<CategoryId>('food');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod | ''>('upi');
  const [note, setNote] = useState('');
  const [quickText, setQuickText] = useState('');
  const [quickHint, setQuickHint] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [listening, setListening] = useState(false);
  const submittingRef = useRef(false);
  const recognitionRef = useRef<SpeechRecognitionInstance | null>(null);
  const amountInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!txModalOpen) return;
    submittingRef.current = false;
    const focusTimer = window.requestAnimationFrame(() => amountInputRef.current?.focus());
    setError(null);
    setUnlinkFromPlan(false);
    setQuickText('');
    setQuickHint(null);
    if (txModalInitial) {
      setType(txModalInitial.type || 'expense');
      setAmountStr(txModalInitial.amountMinor ? minorToMajorString(txModalInitial.amountMinor) : '');
      setDate(txModalInitial.date || effectiveToday);
      setCategory(txModalInitial.category || (txModalInitial.type === 'income' ? 'income' : 'food'));
      setPaymentMethod(txModalInitial.paymentMethod || 'upi');
      setNote(txModalInitial.note || '');
    } else {
      setType('expense');
      setAmountStr('');
      setDate(effectiveToday);
      setCategory('food');
      setPaymentMethod('upi');
      setNote('');
    }
    return () => {
      window.cancelAnimationFrame(focusTimer);
      recognitionRef.current?.stop();
      setListening(false);
    };
  }, [txModalOpen, txModalInitial, effectiveToday]);

  if (!shouldRender) return null;

  const availableCategories =
    type === 'income'
      ? ['income', ...dataset.customCategories.filter((c) => c.type === 'income').map((c) => c.id)]
      : [...EXPENSE_CATEGORY_IDS, ...dataset.customCategories.filter((c) => c.type === 'expense').map((c) => c.id)];

  const handleParseQuickEntry = (overrideText?: string) => {
    const src = (overrideText ?? quickText).trim();
    if (!src) return;
    const parsed = parseNaturalLanguageEntry(src, effectiveToday);
    setType(parsed.type);
    setCategory(parsed.category);
    setDate(parsed.date);
    setNote(parsed.note);
    if (parsed.paymentMethod) setPaymentMethod(parsed.paymentMethod);
    if (parsed.amountMinor !== null) setAmountStr(minorToMajorString(parsed.amountMinor));
    setError(null);
    setQuickHint(
      parsed.amountMinor !== null
        ? 'Extracted fields loaded below — review and confirm.'
        : t('validationPositiveAmount')
    );
  };

  const handleVoiceInput = () => {
    const win = window as unknown as {
      SpeechRecognition?: new () => SpeechRecognitionInstance;
      webkitSpeechRecognition?: new () => SpeechRecognitionInstance;
    };
    const SpeechRec = win.SpeechRecognition || win.webkitSpeechRecognition;
    if (!SpeechRec) {
      pushToast('Voice input is not supported in this browser.', 'warning');
      return;
    }
    if (listening) {
      recognitionRef.current?.stop();
      setListening(false);
      return;
    }
    try {
      const rec = new SpeechRec();
      recognitionRef.current = rec;
      rec.lang = preferences.language === 'hi' ? 'hi-IN' : preferences.language === 'gu' ? 'gu-IN' : 'en-IN';
      rec.interimResults = false;
      rec.maxAlternatives = 1;
      rec.onresult = (e) => {
        const transcript = e.results?.[0]?.[0]?.transcript || '';
        if (transcript) {
          setQuickText(transcript);
          handleParseQuickEntry(transcript);
        }
      };
      rec.onerror = () => setListening(false);
      rec.onend = () => setListening(false);
      setListening(true);
      rec.start();
    } catch {
      setListening(false);
      pushToast('Microphone access could not be started.', 'warning');
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (submittingRef.current) return;

    const amountMinor = parseAmountToMinor(amountStr);
    if (amountMinor === null || amountMinor <= 0) {
      setError(t('validationPositiveAmount'));
      return;
    }
    if (!isValidLocalDate(date)) {
      setError(t('validationInvalidDate'));
      return;
    }
    if (!category) {
      setError(t('validationRequiredField'));
      return;
    }
    if (isLinkedPayment && !unlinkFromPlan && type !== 'expense') {
      setError(t('linkedPaymentTypeError', 'Linked plan payments must remain expenses. Check "Unlink from plan" to convert to income and reopen the bill.'));
      return;
    }

    submittingRef.current = true;
    const payload: Partial<typeof txModalInitial> & {
      type: TransactionType;
      amountMinor: number;
      date: string;
      category: CategoryId;
      note: string;
      paymentMethod?: PaymentMethod;
      occurrenceId?: string;
      subscriptionId?: string;
      recurringTemplateId?: string;
    } = {
      type,
      amountMinor,
      date,
      category,
      note: note.trim() || resolveCategoryMeta(category, dataset.customCategories).label,
      paymentMethod: paymentMethod || undefined,
    };

    if (isLinkedPayment && unlinkFromPlan) {
      payload.occurrenceId = undefined;
      payload.subscriptionId = undefined;
      payload.recurringTemplateId = undefined;
    }

    if (isEditing && txModalInitial?.id) {
      updateTransaction(txModalInitial.id, payload);
    } else {
      addTransaction(payload);
    }
    closeTransactionModal();
  };

  return (
    <div
      className={`fixed inset-0 z-50 bg-[#151125]/44 backdrop-blur-[3px] flex items-end md:items-stretch md:justify-end ${
        isClosing ? 'sw-anim-backdrop-out pointer-events-none' : 'sw-anim-backdrop-in'
      }`}
      onClick={closeTransactionModal}
      role="dialog"
      aria-modal="true"
      aria-label={isEditing ? t('edit') : t('addTransaction')}
      data-testid="transaction-modal"
    >
      <div
        className={`w-full md:max-w-md sw-glass-float rounded-t-3xl md:rounded-t-none md:rounded-l-3xl max-h-[92dvh] md:max-h-full flex flex-col overflow-hidden ${
          isClosing ? 'sw-anim-tx-panel-out' : 'sw-anim-tx-panel-in'
        }`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="md:hidden w-10 h-1.5 bg-slate-400/50 dark:bg-slate-600 rounded-full mx-auto mt-3" />
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-900/10 dark:border-white/10">
          <h2 className="text-lg font-bold text-slate-900 dark:text-white">
            {isEditing ? `${t('edit')} · ${t('nav_transactions')}` : t('addTransaction')}
          </h2>
          <button
            type="button"
            onClick={closeTransactionModal}
            aria-label={t('close')}
            className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl text-slate-600 dark:text-slate-300 hover:bg-slate-900/5 dark:hover:bg-white/10"
          >
            <X size={20} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto px-6 py-5 space-y-5">
          {isLinkedPayment && (
            <div className="rounded-2xl bg-[#7045D9]/[0.08] dark:bg-[#B99AFF]/[0.12] border border-[#7045D9]/25 p-3.5 space-y-2">
              <p className="text-xs font-medium text-[#24163D] dark:text-[#F8F6FF]">
                {t('linkedPaymentNotice', 'This expense is linked to a subscription or recurring bill occurrence.')}
              </p>
              <label className="flex items-center gap-2 text-xs text-[#5B4978] dark:text-[#D5CCE8] cursor-pointer min-h-[32px]">
                <input
                  type="checkbox"
                  checked={unlinkFromPlan}
                  onChange={(e) => setUnlinkFromPlan(e.target.checked)}
                  className="rounded accent-[#7045D9]"
                  data-testid="unlink-payment-checkbox"
                />
                <span>{t('unlinkPaymentLabel', 'Unlink from plan (reopens the obligation)')}</span>
              </label>
            </div>
          )}

          {!isEditing && (
            <div className="space-y-2 pb-4 border-b border-slate-900/10 dark:border-white/10">
              <label htmlFor="sw-nlp-input" className="block text-xs font-semibold text-slate-700 dark:text-slate-200">
                {t('parseEntry')}
              </label>
              <div className="flex items-center gap-2">
                <input
                  id="sw-nlp-input"
                  type="text"
                  value={quickText}
                  onChange={(e) => setQuickText(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleParseQuickEntry();
                    }
                  }}
                  placeholder={t('quickEntryPlaceholder')}
                  className="sw-field flex-1 min-w-0 rounded-xl px-3.5 py-2.5 text-sm min-h-[44px]"
                />
                <button
                  type="button"
                  onClick={handleVoiceInput}
                  aria-label={t('voiceEntry')}
                  className={`min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl border transition-colors ${
                    listening
                      ? 'bg-red-600 text-white border-red-600'
                      : 'sw-btn-ghost'
                  }`}
                >
                  {listening ? <MicOff size={17} /> : <Mic size={17} />}
                </button>
                <button
                  type="button"
                  onClick={() => handleParseQuickEntry()}
                  className="sw-btn-primary min-h-[44px] px-3.5 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
                >
                  <Wand2 size={14} aria-hidden="true" />
                  <span>{t('parseEntry')}</span>
                </button>
              </div>
              {quickHint && (
                <p className="text-xs text-[#7045D9] dark:text-[#B99AFF]">{quickHint}</p>
              )}
            </div>
          )}

          <div>
            <span className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-2">
              {t('type')}
            </span>
            <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-slate-900/5 dark:bg-white/10">
              <button
                type="button"
                onClick={() => {
                  setType('expense');
                  if (category === 'income') setCategory('food');
                }}
                className={`py-2.5 rounded-lg text-sm font-semibold transition-colors min-h-[44px] ${
                  type === 'expense'
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                {t('expense')}
              </button>
              <button
                type="button"
                disabled={isLinkedPayment && !unlinkFromPlan}
                title={isLinkedPayment && !unlinkFromPlan ? t('unlinkPaymentLabel', 'Unlink from plan (reopens the obligation)') : undefined}
                onClick={() => {
                  setType('income');
                  setCategory('income');
                }}
                className={`py-2.5 rounded-lg text-sm font-semibold transition-colors min-h-[44px] disabled:opacity-45 disabled:cursor-not-allowed ${
                  type === 'income'
                    ? 'bg-white dark:bg-slate-900 text-emerald-700 dark:text-emerald-400 shadow-sm'
                    : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                {t('income')}
              </button>
            </div>
          </div>

          <div>
            <label htmlFor="sw-tx-amount" className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1.5">
              {t('amount')} *
            </label>
            <input
              ref={amountInputRef}
              id="sw-tx-amount"
              type="text"
              inputMode="decimal"
              required
              value={amountStr}
              onChange={(e) => setAmountStr(e.target.value)}
              placeholder="0.00"
              className="sw-field w-full rounded-xl px-4 py-3 text-xl font-bold font-mono tabular-nums min-h-[52px]"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="sw-tx-date" className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1.5">
                {t('date')} *
              </label>
              <input
                id="sw-tx-date"
                type="date"
                required
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="sw-field w-full rounded-xl px-3.5 py-2.5 text-sm tabular-nums min-h-[44px]"
              />
              {date > effectiveToday && (
                <p className="text-[11px] text-amber-700 dark:text-amber-300 mt-1">
                  {t('futureScheduled')} · {date}
                </p>
              )}
            </div>

            <div>
              <label htmlFor="sw-tx-category" className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1.5">
                {t('category')} *
              </label>
              <select
                id="sw-tx-category"
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="sw-field w-full rounded-xl px-3.5 py-2.5 text-sm min-h-[44px]"
              >
                {availableCategories.map((cid) => {
                  const meta = resolveCategoryMeta(cid, dataset.customCategories);
                  return (
                    <option key={cid} value={cid}>
                      {meta.labelKey ? t(meta.labelKey, meta.label) : meta.label}
                    </option>
                  );
                })}
              </select>
            </div>
          </div>

          <div>
            <label htmlFor="sw-tx-method" className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1.5">
              {t('paymentMethod')}
            </label>
            <select
              id="sw-tx-method"
              value={paymentMethod}
              onChange={(e) => setPaymentMethod(e.target.value as PaymentMethod | '')}
              className="sw-field w-full rounded-xl px-3.5 py-2.5 text-sm min-h-[44px]"
            >
              <option value="">—</option>
              {PAYMENT_METHODS.map((pm) => (
                <option key={pm} value={pm}>
                  {t(`pm_${pm}`, pm)}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="sw-tx-note" className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1.5">
              {t('note')}
            </label>
            <input
              id="sw-tx-note"
              type="text"
              maxLength={140}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder={t('note')}
              className="sw-field w-full rounded-xl px-3.5 py-2.5 text-sm min-h-[44px]"
            />
          </div>

          {error && (
            <div role="alert" className="rounded-xl bg-red-500/10 border border-red-500/30 px-4 py-2.5 text-xs font-medium text-red-700 dark:text-red-300">
              {error}
            </div>
          )}

          <div className="pt-2 flex flex-col-reverse sm:flex-row items-stretch sm:items-center gap-2.5">
            {isEditing && txModalInitial?.id && (
              <button
                type="button"
                onClick={() => {
                  deleteTransactions([txModalInitial.id!]);
                  closeTransactionModal();
                }}
                className="px-4 py-3 rounded-xl text-sm font-semibold text-red-700 dark:text-red-400 hover:bg-red-500/10 transition-colors min-h-[46px]"
              >
                {t('delete')}
              </button>
            )}
            <div className="flex-1" />
            <button
              type="button"
              onClick={closeTransactionModal}
              className="sw-btn-ghost px-5 py-3 rounded-xl text-sm font-semibold min-h-[46px]"
            >
              {t('cancel')}
            </button>
            <button
              type="submit"
              className="sw-btn-primary px-6 py-3 rounded-xl text-sm font-semibold min-h-[46px]"
            >
              {t('save')}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
