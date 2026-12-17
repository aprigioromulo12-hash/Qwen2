import React, { useMemo, useRef, useState } from 'react';
import { Download, Search, Trash2, Upload } from 'lucide-react';
import { ChatRole, MemoryEntry } from '../types/noct';

interface MemoryManagerProps {
  memory: MemoryEntry[];
  personaName: string;
  onDeleteEntry: (id: string) => void;
  onClearAll: () => void;
  onExport: (mode: 'full' | 'context30') => void;
  onImport: (entries: MemoryEntry[]) => void;
  onGoToChat: () => void;
}

type RoleFilter = 'todos' | ChatRole;

export const MemoryManager: React.FC<MemoryManagerProps> = ({
  memory,
  personaName,
  onDeleteEntry,
  onClearAll,
  onExport,
  onImport,
  onGoToChat,
}) => {
  const [roleFilter, setRoleFilter] = useState<RoleFilter>('todos');
  const [search, setSearch] = useState('');
  const [confirmClear, setConfirmClear] = useState(false);
  const [statusNote, setStatusNote] = useState<string | null>(null);
  const importInputRef = useRef<HTMLInputElement | null>(null);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return [...memory]
      .reverse()
      .filter((entry) => {
        if (roleFilter !== 'todos' && entry.role !== roleFilter) return false;
        if (!q) return true;
        return entry.text.toLowerCase().includes(q) || entry.data.toLowerCase().includes(q);
      });
  }, [memory, roleFilter, search]);

  const handleImportFile = (file: File) => {
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result || '[]'));
        const list: unknown[] | null = Array.isArray(parsed)
          ? parsed
          : Array.isArray(parsed?.memory)
            ? parsed.memory
            : null;
        if (!list) {
          setStatusNote('Arquivo JSON inválido. Esperado um array de memórias.');
          return;
        }
        const normalized: MemoryEntry[] = list
          .filter(
            (item): item is Record<string, unknown> =>
              Boolean(item) &&
              typeof item === 'object' &&
              typeof (item as Record<string, unknown>).text === 'string' &&
              typeof (item as Record<string, unknown>).role === 'string'
          )
          .map((item, idx) => ({
            id: typeof item.id === 'string' ? item.id : `imp_${Date.now()}_${idx}`,
            role:
              item.role === 'faixa' || item.role === 'luna' || item.role === 'sistema'
                ? item.role
                : 'luna',
            text: String(item.text),
            data: typeof item.data === 'string' ? item.data : '--:--',
            model: typeof item.model === 'string' ? item.model : undefined,
          }));
        onImport(normalized);
        setStatusNote(`${normalized.length} registros importados para a Memória Viva.`);
      } catch {
        setStatusNote('Não foi possível ler o arquivo JSON selecionado.');
      }
    };
    reader.readAsText(file);
  };

  return (
    <div className="flex-1 overflow-y-auto bg-[#090D12] px-4 sm:px-6 lg:px-10 py-8">
      <div className="max-w-5xl mx-auto space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div>
            <h1 className="text-2xl sm:text-3xl font-semibold text-[#E6EEF5] tracking-tight">
              Memória Viva
            </h1>
            <p className="text-sm text-[#8DA1B5] mt-1">
              Histórico local persistente com capacidade para até 500 interações. As últimas 30
              alimentam o contexto contínuo do NOCT.
            </p>
          </div>
          <div className="font-mono text-sm text-emerald-400 tabular-nums shrink-0">
            {memory.length} / 500 registros
          </div>
        </div>

        {/* Actions toolbar */}
        <div className="p-4 rounded-lg bg-[#0F151D] border border-[#1B2430] flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => onExport('full')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded bg-[#161F2A] border border-[#243040] text-[#E6EEF5] hover:border-emerald-500/40 whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Exportar Tudo</span>
          </button>

          <button
            type="button"
            onClick={() => onExport('context30')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded bg-[#161F2A] border border-[#243040] text-[#E6EEF5] hover:border-emerald-500/40 whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Exportar Últimos 30</span>
          </button>

          <input
            ref={importInputRef}
            type="file"
            accept=".json"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) {
                handleImportFile(file);
                e.target.value = '';
              }
            }}
          />
          <button
            type="button"
            onClick={() => importInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded bg-[#161F2A] border border-[#243040] text-[#E6EEF5] hover:border-emerald-500/40 whitespace-nowrap"
          >
            <Upload className="w-3.5 h-3.5" />
            <span>Importar JSON</span>
          </button>

          <div className="ml-auto flex items-center gap-2">
            {confirmClear ? (
              <>
                <span className="text-xs text-amber-300">Confirmar limpeza total?</span>
                <button
                  type="button"
                  onClick={() => {
                    onClearAll();
                    setConfirmClear(false);
                    setStatusNote('Memória Viva limpa.');
                  }}
                  className="px-3 py-2 text-xs font-semibold rounded bg-red-600 text-white hover:bg-red-500 whitespace-nowrap"
                >
                  Sim, limpar
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmClear(false)}
                  className="px-3 py-2 text-xs font-medium rounded bg-[#161F2A] text-[#8DA1B5] hover:text-[#E6EEF5] whitespace-nowrap"
                >
                  Cancelar
                </button>
              </>
            ) : (
              <button
                type="button"
                disabled={memory.length === 0}
                onClick={() => setConfirmClear(true)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded bg-[#1A1215] border border-red-500/35 text-red-300 hover:bg-red-500/15 disabled:opacity-40 whitespace-nowrap"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Limpar Tudo</span>
              </button>
            )}
          </div>
        </div>

        {statusNote && (
          <div className="px-4 py-2.5 rounded border border-emerald-500/30 bg-emerald-500/10 text-xs text-emerald-200 flex items-center justify-between">
            <span>{statusNote}</span>
            <button
              type="button"
              onClick={() => setStatusNote(null)}
              className="text-xs underline ml-4"
            >
              Fechar
            </button>
          </div>
        )}

        {/* Filter & Search */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-1 p-1 bg-[#0F151D] border border-[#1B2430] rounded-md">
            {(
              [
                { id: 'todos', label: 'Todos' },
                { id: 'faixa', label: personaName },
                { id: 'luna', label: 'NOCT' },
                { id: 'sistema', label: 'Sistema' },
              ] as Array<{ id: RoleFilter; label: string }>
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setRoleFilter(tab.id)}
                className={`px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap ${
                  roleFilter === tab.id
                    ? 'bg-[#1B2430] text-[#E6EEF5]'
                    : 'text-[#8DA1B5] hover:text-[#E6EEF5]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="relative w-full sm:w-64">
            <Search className="w-4 h-4 text-[#6B8096] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar na memória..."
              aria-label="Buscar na memória"
              className="w-full h-9 pl-9 pr-3 bg-[#0F151D] border border-[#1B2430] rounded-md text-xs text-[#E6EEF5] placeholder:text-[#5F7388] focus:outline-none focus:border-emerald-500"
            />
          </div>
        </div>

        {/* Entries list */}
        {memory.length === 0 ? (
          <div className="p-10 rounded-lg border border-[#1B2430] bg-[#0F151D] text-center">
            <p className="text-sm text-[#8DA1B5] mb-4">
              A Memória Viva ainda está vazia. Comece uma conversa ou importe um backup JSON.
            </p>
            <button
              type="button"
              onClick={onGoToChat}
              className="px-4 py-2 text-xs font-semibold rounded bg-emerald-500 text-[#06120D] hover:bg-emerald-400"
            >
              Ir para Conversa
            </button>
          </div>
        ) : filtered.length === 0 ? (
          <div className="p-8 rounded-lg border border-[#1B2430] bg-[#0F151D] text-center text-sm text-[#8DA1B5]">
            Nenhum registro encontrado para os filtros aplicados.
          </div>
        ) : (
          <div className="border border-[#1B2430] rounded-lg divide-y divide-[#1B2430] bg-[#0F151D]">
            {filtered.map((entry) => (
              <div
                key={entry.id}
                className="p-4 flex items-start justify-between gap-4 hover:bg-[#131B25] transition-colors"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2 text-xs text-[#8DA1B5] mb-1.5">
                    <span
                      className={`font-mono font-semibold ${
                        entry.role === 'luna'
                          ? 'text-emerald-400'
                          : entry.role === 'sistema'
                            ? 'text-amber-400'
                            : 'text-[#E6EEF5]'
                      }`}
                    >
                      {entry.role === 'faixa'
                        ? personaName.toUpperCase()
                        : entry.role === 'luna'
                          ? 'NOCT'
                          : 'SISTEMA'}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums">{entry.data}</span>
                    {entry.model && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono text-[#6B8096]">{entry.model}</span>
                      </>
                    )}
                  </div>
                  <p className="text-sm text-[#DCE6F0] whitespace-pre-wrap break-words">
                    {entry.text}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => onDeleteEntry(entry.id)}
                  title="Remover registro"
                  aria-label="Remover registro"
                  className="p-2 rounded text-[#6B8096] hover:text-red-400 hover:bg-[#1B2430] transition-colors shrink-0"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
