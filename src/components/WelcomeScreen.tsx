import React, { useState } from 'react';
import { ArrowRight, Compass, Upload, Plus, Wallet } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { BrandMark } from './BrandMark';

export function WelcomeScreen() {
  const {
    startGuidedTour,
    enterPersonalWorkspace,
    setActivePage,
    openAddTransaction,
    setCsvModalOpen,
    updatePreferences,
    preferences,
    t,
  } = useApp();
  const [nameInput, setNameInput] = useState(preferences.userName || '');

  const persistOptionalName = (includeName: boolean) => {
    const cleaned = includeName ? nameInput.trim().slice(0, 48) : '';
    updatePreferences({
      userName: cleaned || undefined,
      onboardingDismissed: true,
      introCompleted: true,
    });
  };

  const handleStartInteractiveDemo = async (e?: React.FormEvent) => {
    e?.preventDefault();
    await startGuidedTour({ userName: nameInput });
  };

  const handleOpenWorkspace = async () => {
    persistOptionalName(true);
    await enterPersonalWorkspace();
  };

  const handleGuestDemo = async () => {
    await startGuidedTour({ guest: true });
  };

  const handlePersonalQuickJump = async (action: () => void) => {
    persistOptionalName(true);
    await enterPersonalWorkspace();
    action();
  };

  return (
    <div className="min-h-dvh sw-canvas-bg flex items-center justify-center px-4 py-8 sm:py-12">
      <div className="w-full max-w-xl sw-glass-hero rounded-[2rem] p-6 sm:p-10 text-center">
        <div className="flex justify-center mb-4">
          <BrandMark size={80} eager />
        </div>

        <h1
          className="text-3xl sm:text-4xl font-extrabold tracking-tight text-[#24163D] dark:text-white mb-1.5"
          style={{ textWrap: 'balance' }}
        >
          {t('welcomeHeading', 'Welcome to SpendWise')}
        </h1>
        <p className="text-sm font-semibold text-[#7045D9] dark:text-[#C8B2FF] tracking-wide mb-2">
          {t('tagline')}
        </p>
        <p className="text-sm sm:text-base text-[#5B4978] dark:text-[#D5CCE8] max-w-md mx-auto leading-relaxed mb-7">
          {t('welcomeMakeEveryRupee', "Let's make every rupee count.")}
        </p>

        <form onSubmit={handleStartInteractiveDemo} className="space-y-3.5 text-left max-w-sm mx-auto mb-6">
          <div>
            <label
              htmlFor="sw-welcome-name"
              className="block text-xs font-semibold text-[#423363] dark:text-[#DCD5F2] mb-1.5"
            >
              {t('yourNameLabel', 'Your name')}{' '}
              <span className="font-normal text-[#5B4978] dark:text-[#B8AED6]">({t('optional', 'optional')})</span>
            </label>
            <input
              id="sw-welcome-name"
              data-testid="welcome-name-input"
              type="text"
              maxLength={48}
              value={nameInput}
              onChange={(e) => setNameInput(e.target.value)}
              placeholder={t('yourNamePlaceholder', 'Enter your preferred name')}
              autoComplete="given-name"
              className="sw-field w-full rounded-xl px-4 py-3 text-sm min-h-[46px]"
            />
          </div>

          <button
            type="submit"
            data-testid="welcome-demo-btn"
            className="w-full sw-btn-primary inline-flex items-center justify-center gap-2 px-6 py-3 rounded-2xl font-semibold text-sm sm:text-base min-h-[48px]"
          >
            <Compass size={18} aria-hidden="true" />
            <span>{t('startInteractiveDemo', 'Start Interactive Demo')}</span>
            <ArrowRight size={18} aria-hidden="true" />
          </button>

          <button
            type="button"
            data-testid="welcome-workspace-btn"
            onClick={() => void handleOpenWorkspace()}
            className="w-full sw-btn-ghost inline-flex items-center justify-center gap-2 px-6 py-3 rounded-2xl font-semibold text-sm min-h-[48px] text-[#5A31BE] dark:text-[#D2BFFF]"
          >
            <Wallet size={17} className="text-[#7045D9] dark:text-[#B99AFF]" aria-hidden="true" />
            <span>{t('openMyWorkspace', 'Open My Workspace')}</span>
          </button>

          <div className="text-center pt-1">
            <button
              type="button"
              data-testid="welcome-guest-btn"
              onClick={() => void handleGuestDemo()}
              className="text-xs font-semibold text-[#5B4978] dark:text-[#C8BDE0] hover:text-[#7045D9] dark:hover:text-[#B99AFF] underline min-h-[40px] px-3 rounded-xl focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#7045D9]"
            >
              {t('continueAsGuest', 'Continue as Guest')}
            </button>
          </div>
        </form>

        <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1 text-xs sm:text-sm text-[#423363] dark:text-[#DCD5F2] border-t border-[#24163D]/10 dark:border-white/10 pt-5">
          <button
            type="button"
            onClick={() => void handlePersonalQuickJump(() => setActivePage('budgets'))}
            className="inline-flex items-center gap-1.5 hover:text-[#7045D9] dark:hover:text-[#B99AFF] font-medium min-h-[40px] px-2 rounded-xl"
          >
            <Wallet size={15} aria-hidden="true" />
            <span>{t('setupBudget')}</span>
          </button>
          <button
            type="button"
            onClick={() => void handlePersonalQuickJump(() => setCsvModalOpen(true))}
            className="inline-flex items-center gap-1.5 hover:text-[#7045D9] dark:hover:text-[#B99AFF] font-medium min-h-[40px] px-2 rounded-xl"
          >
            <Upload size={15} aria-hidden="true" />
            <span>{t('importCsv')}</span>
          </button>
          <button
            type="button"
            onClick={() => void handlePersonalQuickJump(() => openAddTransaction(null))}
            className="inline-flex items-center gap-1.5 hover:text-[#7045D9] dark:hover:text-[#B99AFF] font-medium min-h-[40px] px-2 rounded-xl"
          >
            <Plus size={15} aria-hidden="true" />
            <span>{t('addFirstTx')}</span>
          </button>
        </div>

        <p className="mt-5 text-[11px] text-[#5B4978] dark:text-[#B8AED6]">
          {t('welcomeLocalNote', 'Your name and records stay private on this device. No account, password, or bank details required.')}
        </p>
      </div>
    </div>
  );
}
