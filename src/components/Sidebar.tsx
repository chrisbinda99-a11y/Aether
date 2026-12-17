import React from 'react';
import {
  Activity,
  FlaskConical,
  History,
  Network,
  PanelRight,
  ShieldAlert,
  ShieldCheck,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import { getT } from '../core/i18n';
import type { Locale } from '../core/schemas';

export type NavTabId =
  | 'mission'
  | 'radar'
  | 'audit'
  | 'consent'
  | 'fixes'
  | 'timemachine'
  | 'selftest';

interface SidebarProps {
  activeTab: NavTabId;
  onSelectTab: (tab: NavTabId) => void;
  locale: Locale;
  activeCanariesCount: number;
  openFindingsCount: number;
  autopilotEnabled?: boolean;
  panicModeActive: boolean;
  onOpenSidePanel: () => void;
  onTriggerPanic: () => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

export const Sidebar: React.FC<SidebarProps> = ({
  activeTab,
  onSelectTab,
  locale,
  activeCanariesCount,
  openFindingsCount,
  autopilotEnabled = true,
  panicModeActive,
  onOpenSidePanel,
  onTriggerPanic,
  mobileOpen,
  onCloseMobile,
}) => {
  const t = getT(locale);

  const items: Array<{ id: NavTabId; label: string; icon: React.ReactNode; meta?: string }> = [
    { id: 'mission', label: t.nav.mission, icon: <Activity className="w-4 h-4 shrink-0" /> },
    { id: 'radar', label: t.nav.radar, icon: <Network className="w-4 h-4 shrink-0" /> },
    {
      id: 'audit',
      label: t.nav.audit,
      icon: <ShieldAlert className="w-4 h-4 shrink-0" />,
      meta: openFindingsCount > 0 ? String(openFindingsCount) : undefined,
    },
    {
      id: 'consent',
      label: t.nav.consent,
      icon: <ShieldCheck className="w-4 h-4 shrink-0" />,
      meta: autopilotEnabled ? (locale === 'de' ? 'AN' : 'ON') : locale === 'de' ? 'AUS' : 'OFF',
    },
    {
      id: 'fixes',
      label: t.nav.fixes,
      icon: <SlidersHorizontal className="w-4 h-4 shrink-0" />,
      meta: activeCanariesCount > 0 ? `${activeCanariesCount}C` : undefined,
    },
    { id: 'timemachine', label: t.nav.timemachine, icon: <History className="w-4 h-4 shrink-0" /> },
    { id: 'selftest', label: t.nav.selftest, icon: <FlaskConical className="w-4 h-4 shrink-0" /> },
  ];

  const navContent = (
    <div className="flex flex-col h-full bg-white dark:bg-[#0B0F17] border-r border-slate-200 dark:border-slate-800 w-64 shrink-0">
      <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
        <div>
          <span className="text-base font-bold tracking-tight text-slate-900 dark:text-slate-100 block">
            {t.brand}
          </span>
          <span className="text-xs text-slate-500 dark:text-slate-400 block">
            {t.subtitle}
          </span>
        </div>
        <button
          type="button"
          onClick={onCloseMobile}
          aria-label={locale === 'de' ? 'Navigation schließen' : 'Close navigation'}
          className="lg:hidden p-1.5 text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <nav aria-label="Primary navigation" className="flex-1 px-3 py-4 space-y-1 overflow-y-auto">
        {items.map((item) => {
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                onSelectTab(item.id);
                onCloseMobile();
              }}
              aria-current={active ? 'page' : undefined}
              className={`w-full flex items-center justify-between px-3 py-2.5 text-sm font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                active
                  ? 'bg-cyan-50 text-cyan-900 dark:bg-cyan-950/50 dark:text-cyan-200 border border-cyan-200 dark:border-cyan-800/60'
                  : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800/60 hover:text-slate-900 dark:hover:text-slate-100 border border-transparent'
              }`}
            >
              <span className="flex items-center gap-2.5 truncate">
                {item.icon}
                <span className="truncate">{item.label}</span>
              </span>
              {item.meta && (
                <span className="font-mono tabular-nums text-xs text-slate-500 dark:text-slate-400 ml-2">
                  {item.meta}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      <div className="p-4 border-t border-slate-200 dark:border-slate-800 space-y-2.5">
        <button
          type="button"
          onClick={() => {
            onOpenSidePanel();
            onCloseMobile();
          }}
          className="w-full flex items-center justify-between px-3 py-2 text-xs font-medium rounded-md border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap"
        >
          <span className="flex items-center gap-2">
            <PanelRight className="w-3.5 h-3.5" />
            <span>{t.actions.sidePanel}</span>
          </span>
          <span className="font-mono text-[11px] text-slate-400">Alt+Shift+S</span>
        </button>

        <button
          type="button"
          onClick={onTriggerPanic}
          className={`w-full flex items-center justify-between px-3 py-2.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
            panicModeActive
              ? 'bg-emerald-700 text-white hover:bg-emerald-800'
              : 'bg-rose-600 text-white hover:bg-rose-700'
          }`}
        >
          <span className="truncate">
            {panicModeActive ? t.actions.panicResume : t.actions.panic}
          </span>
          <span className="font-mono text-[11px] text-white/90 shrink-0 ml-1">Alt+Shift+R</span>
        </button>
      </div>
    </div>
  );

  return (
    <>
      <aside className="hidden lg:block h-full shrink-0">{navContent}</aside>
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-950/50"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <div className="relative z-10 h-full">{navContent}</div>
        </div>
      )}
    </>
  );
};
