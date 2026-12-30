import { memo, useEffect } from 'react';
import { AppProvider, useApp } from './context/AppContext';
import { PageId } from './types/finance';
import { Layout } from './components/Layout';
import { WelcomeScreen } from './components/WelcomeScreen';
import { IntroSplash } from './components/IntroSplash';
import { GuidedTour } from './components/GuidedTour';
import { TransactionModal } from './components/TransactionModal';
import { PurchaseSimulatorModal } from './components/PurchaseSimulatorModal';
import { GlobalSearchModal } from './components/GlobalSearchModal';
import { NotificationsDrawer } from './components/NotificationsDrawer';
import { ShortcutsModal } from './components/ShortcutsModal';
import { CsvImportModal } from './components/CsvImportModal';
import { ToastHost } from './components/ToastHost';
import { OverviewView } from './components/views/OverviewView';
import { TransactionsView } from './components/views/TransactionsView';
import { BudgetsView } from './components/views/BudgetsView';
import { SubscriptionsView } from './components/views/SubscriptionsView';
import { AnalyticsView } from './components/views/AnalyticsView';
import { CalendarView } from './components/views/CalendarView';
import { GoalsView } from './components/views/GoalsView';
import { SettingsView } from './components/views/SettingsView';

const ActivePageContent = memo(function ActivePageContent({ page }: { page: PageId }) {
  switch (page) {
    case 'overview':
      return <OverviewView />;
    case 'transactions':
      return <TransactionsView />;
    case 'budgets':
      return <BudgetsView />;
    case 'subscriptions':
      return <SubscriptionsView />;
    case 'analytics':
      return <AnalyticsView />;
    case 'calendar':
      return <CalendarView />;
    case 'goals':
      return <GoalsView />;
    case 'settings':
      return <SettingsView />;
    default:
      return <OverviewView />;
  }
});

function AppShell() {
  const { ready, initError, retryInit, showWelcome, activePage, introActive, isDarkTheme, t } = useApp();

  // Guarantee pre-React boot cover is removed as soon as React is ready or IntroSplash takes over
  useEffect(() => {
    if (ready && !introActive && typeof document !== 'undefined') {
      document.documentElement.removeAttribute('data-sw-boot');
    }
  }, [ready, introActive]);

  if (!ready && introActive) {
    return <IntroSplash />;
  }

  if (!ready) {
    return (
      <div
        className={`min-h-screen w-full flex flex-col items-center justify-center px-6 ${
          isDarkTheme ? 'sw-intro-opaque-dark text-[#F8F6FF]' : 'sw-intro-opaque-light text-[#24163D]'
        }`}
      >
        {initError ? (
          <div
            role="alert"
            className="rounded-2xl border border-[#24163D]/12 dark:border-white/15 bg-white dark:bg-[#1D1536] px-6 py-5 max-w-sm w-full text-center space-y-3 shadow-sm"
          >
            <p className="text-sm font-semibold">
              {t('initErrorTitle', 'Could not load your SpendWise workspace.')}
            </p>
            <button
              type="button"
              onClick={retryInit}
              className="sw-btn-primary w-full min-h-[44px] rounded-xl text-sm font-semibold"
            >
              {t('initErrorRetry', 'Try again')}
            </button>
          </div>
        ) : (
          <div
            className="w-8 h-8 rounded-full border-2 border-[#7045D9] border-t-transparent animate-spin"
            aria-label="Loading SpendWise"
          />
        )}
      </div>
    );
  }

  return (
    <>
      <div inert={introActive ? true : undefined}>
        {showWelcome ? (
          <WelcomeScreen />
        ) : (
          <Layout>
            <ActivePageContent page={activePage} />
          </Layout>
        )}

        <GuidedTour />
        <TransactionModal />
        <PurchaseSimulatorModal />
        <GlobalSearchModal />
        <NotificationsDrawer />
        <ShortcutsModal />
        <CsvImportModal />
        <ToastHost />
      </div>

      <IntroSplash />
    </>
  );
}

export default function App() {
  return (
    <AppProvider>
      <AppShell />
    </AppProvider>
  );
}
