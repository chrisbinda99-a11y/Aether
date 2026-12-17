import React from 'react';
import { Menu, Moon, RefreshCw, Sun } from 'lucide-react';
import { getT } from '../core/i18n';
import type { BrowserTabSession, Locale, ThemeMode } from '../core/schemas';
import type { NavTabId } from './Sidebar';

interface TopBarProps {
  activeTab: NavTabId;
  tabs: BrowserTabSession[];
  selectedTabId: number;
  onSelectTabId: (tabId: number) => void;
  onRunAudit: () => void;
  auditing: boolean;
  locale: Locale;
  onToggleLocale: () => void;
  theme: ThemeMode;
  onToggleTheme: () => void;
  onOpenMobileMenu: () => void;
}

export const TopBar: React.FC<TopBarProps> = ({
  activeTab,
  tabs,
  selectedTabId,
  onSelectTabId,
  onRunAudit,
  auditing,
  locale,
  onToggleLocale,
  theme,
  onToggleTheme,
  onOpenMobileMenu,
}) => {
  const t = getT(locale);
  const currentTitle = t.nav[activeTab];

  return (
    <header className="h-14 px-4 sm:px-6 bg-white dark:bg-[#0B0F17] border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-4 shrink-0">
      <div className="flex items-center gap-3 min-w-0">
        <button
          type="button"
          onClick={onOpenMobileMenu}
          aria-label={locale === 'de' ? 'Menü öffnen' : 'Open menu'}
          className="lg:hidden p-2 -ml-1 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-md"
        >
          <Menu className="w-4 h-4" />
        </button>

        <div className="flex items-center gap-2 text-sm min-w-0">
          <span className="font-semibold text-slate-900 dark:text-slate-100 whitespace-nowrap shrink-0">
            {t.brand}
          </span>
          <span className="text-slate-300 dark:text-slate-700 shrink-0" aria-hidden="true">
            /
          </span>
          <span className="font-medium text-slate-600 dark:text-slate-300 truncate">
            {currentTitle}
          </span>
        </div>
      </div>

      <div className="flex items-center gap-2 sm:gap-3 shrink-0">
        <label htmlFor="target-tab-select" className="sr-only">
          {locale === 'de' ? 'Aktiver Analyse-Tab' : 'Target inspection tab'}
        </label>
        <select
          id="target-tab-select"
          value={selectedTabId}
          onChange={(e) => onSelectTabId(Number(e.target.value))}
          className="hidden md:block max-w-[215px] text-xs font-mono bg-slate-50 dark:bg-[#111827] border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-200 rounded-md px-2.5 py-1.5 focus:outline-none focus:ring-2 focus:ring-cyan-500"
        >
          {tabs.map((tab) => (
            <option key={tab.tabId} value={tab.tabId}>
              #{tab.tabId} {tab.origin} {tab.isLiveBrowserTab ? '(Live)' : ''}
            </option>
          ))}
        </select>

        <button
          type="button"
          onClick={onToggleLocale}
          aria-label={locale === 'de' ? 'Sprache auf Englisch wechseln' : 'Switch language to German'}
          className="px-2.5 py-1.5 text-xs font-mono font-semibold rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#111827] text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
        >
          {locale.toUpperCase()}
        </button>

        <button
          type="button"
          onClick={onToggleTheme}
          aria-label={
            theme === 'dark'
              ? locale === 'de'
                ? 'Helles Design aktivieren'
                : 'Switch to light theme'
              : locale === 'de'
                ? 'Dunkles Design aktivieren'
                : 'Switch to dark theme'
          }
          className="p-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#111827] text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
        >
          {theme === 'dark' ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
        </button>

        <button
          type="button"
          onClick={onRunAudit}
          disabled={auditing}
          aria-label={t.actions.runAudit}
          className="inline-flex items-center gap-2 px-3 sm:px-4 py-1.5 text-xs font-semibold rounded-md bg-cyan-700 hover:bg-cyan-800 dark:bg-cyan-600 dark:hover:bg-cyan-500 text-white transition-colors whitespace-nowrap shrink-0 disabled:opacity-60"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${auditing ? 'animate-spin' : ''}`} />
          <span className="hidden sm:inline">{t.actions.runAudit}</span>
          <span className="sm:hidden">Audit</span>
        </button>
      </div>
    </header>
  );
};
