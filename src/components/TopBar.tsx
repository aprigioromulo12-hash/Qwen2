import React from 'react';
import { WorkspaceTab } from '../types/noct';

interface TopBarProps {
  activeTab: WorkspaceTab;
  onSelectTab: (tab: WorkspaceTab) => void;
  onExportBackup: () => void;
  memoryCount: number;
}

const NAV_ITEMS: Array<{ id: WorkspaceTab; label: string }> = [
  { id: 'chat', label: 'Conversa' },
  { id: 'bridge', label: 'Ponte' },
  { id: 'servido', label: 'Servido' },
  { id: 'memory', label: 'Memória Viva' },
  { id: 'settings', label: 'Preferências' },
];

export const TopBar: React.FC<TopBarProps> = ({
  activeTab,
  onSelectTab,
  onExportBackup,
  memoryCount,
}) => {
  return (
    <header className="h-14 shrink-0 border-b border-[#1B2430] bg-[#0F151D] px-4 lg:px-6 flex items-center justify-between gap-8">
      <button
        type="button"
        onClick={() => onSelectTab('chat')}
        className="text-lg font-bold tracking-tight text-emerald-400 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400 rounded"
      >
        NOCT
      </button>

      <nav
        aria-label="Navegação principal"
        className="flex items-center gap-5 sm:gap-7 overflow-x-auto no-scrollbar"
      >
        {NAV_ITEMS.map((item) => {
          const isActive = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelectTab(item.id)}
              className={`relative py-4 text-sm font-medium transition-colors duration-150 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400 ${
                isActive ? 'text-[#E6EEF5]' : 'text-[#8DA1B5] hover:text-[#E6EEF5]'
              }`}
            >
              {item.label}
              {item.id === 'memory' && (
                <span className="ml-1.5 font-mono text-xs text-[#6B8096] tabular-nums">
                  {memoryCount}
                </span>
              )}
              {isActive && (
                <span
                  aria-hidden="true"
                  className="absolute inset-x-0 bottom-0 h-0.5 bg-emerald-400"
                />
              )}
            </button>
          );
        })}
      </nav>

      <div className="hidden sm:flex items-center shrink-0">
        <button
          type="button"
          onClick={onExportBackup}
          className="px-4 py-2 text-xs font-semibold bg-emerald-500 text-[#06120D] rounded-md hover:bg-emerald-400 transition-colors duration-150 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-300"
        >
          Exportar Backup
        </button>
      </div>
    </header>
  );
};
