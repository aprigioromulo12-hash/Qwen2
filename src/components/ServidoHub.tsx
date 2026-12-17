import React, { useMemo, useState } from 'react';
import { Check, Copy, ExternalLink, Search, Sparkles } from 'lucide-react';
import { ProviderCategory, SERVIDO_PROVIDERS } from '../data/servidoProviders';

interface ServidoHubProps {
  sharedQuery: string;
  onSharedQueryChange: (val: string) => void;
  onConsultWithNoct: (query: string) => void;
}

type CategoryFilter = 'todos' | ProviderCategory;

export const ServidoHub: React.FC<ServidoHubProps> = ({
  sharedQuery,
  onSharedQueryChange,
  onConsultWithNoct,
}) => {
  const [category, setCategory] = useState<CategoryFilter>('todos');
  const [filterText, setFilterText] = useState('');
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const counts = useMemo(() => {
    return {
      todos: SERVIDO_PROVIDERS.length,
      buscadores: SERVIDO_PROVIDERS.filter((p) => p.category === 'buscadores').length,
      assistentes: SERVIDO_PROVIDERS.filter((p) => p.category === 'assistentes').length,
      inferencia: SERVIDO_PROVIDERS.filter((p) => p.category === 'inferencia').length,
    };
  }, []);

  const filteredProviders = useMemo(() => {
    const q = filterText.trim().toLowerCase();
    return SERVIDO_PROVIDERS.filter((p) => {
      if (category !== 'todos' && p.category !== category) return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.categoryLabel.toLowerCase().includes(q) ||
        p.description.toLowerCase().includes(q)
      );
    });
  }, [category, filterText]);

  const handleCopyPrompt = async (id: string) => {
    const textToCopy = sharedQuery.trim();
    if (!textToCopy) return;
    try {
      await navigator.clipboard.writeText(textToCopy);
      setCopiedId(id);
      window.setTimeout(() => setCopiedId(null), 1800);
    } catch {
      // Ignore if clipboard permission denied
    }
  };

  const tabs: Array<{ id: CategoryFilter; label: string; count: number }> = [
    { id: 'todos', label: 'Todos', count: counts.todos },
    { id: 'buscadores', label: 'Buscadores', count: counts.buscadores },
    { id: 'assistentes', label: 'Assistentes IA', count: counts.assistentes },
    { id: 'inferencia', label: 'Inferência & APIs', count: counts.inferencia },
  ];

  return (
    <div className="flex-1 overflow-y-auto bg-[#090D12] px-4 sm:px-6 lg:px-10 py-8">
      <div className="max-w-6xl mx-auto space-y-6">
        <div className="flex flex-col gap-2">
          <h1 className="text-2xl sm:text-3xl font-semibold text-[#E6EEF5] tracking-tight">
            Central Servido
          </h1>
          <p className="text-sm text-[#8DA1B5] max-w-2xl">
            Diretório unificado dos 28 buscadores, assistentes de IA e plataformas de inferência.
            Escreva uma consulta uma única vez para preparar os links ou pesquisar ao vivo com o NOCT.
          </p>
        </div>

        {/* Unified Query Bar */}
        <div className="p-4 sm:p-5 rounded-lg bg-[#0F151D] border border-[#1B2430] space-y-3">
          <label htmlFor="servido-query" className="block text-xs font-medium text-[#8DA1B5]">
            Consulta ou prompt unificado para os provedores
          </label>
          <div className="flex flex-col sm:flex-row gap-3">
            <input
              id="servido-query"
              type="text"
              value={sharedQuery}
              onChange={(e) => onSharedQueryChange(e.target.value)}
              placeholder="Ex: melhores práticas de segurança residencial ou arquitetura React..."
              className="flex-1 h-11 bg-[#090D12] border border-[#243040] rounded-md px-3.5 text-sm text-[#E6EEF5] placeholder:text-[#5F7388] focus:outline-none focus:border-emerald-500"
            />
            <button
              type="button"
              onClick={() => {
                if (sharedQuery.trim()) {
                  onConsultWithNoct(sharedQuery.trim());
                }
              }}
              disabled={!sharedQuery.trim()}
              className="h-11 px-5 inline-flex items-center justify-center gap-2 rounded-md bg-emerald-500 text-[#06120D] font-semibold text-sm hover:bg-emerald-400 disabled:opacity-45 disabled:cursor-not-allowed transition-colors whitespace-nowrap shrink-0"
            >
              <Sparkles className="w-4 h-4" />
              <span>Consultar no NOCT + Google</span>
            </button>
          </div>
        </div>

        {/* Filter bar */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-[#1B2430] pb-4">
          <div className="flex items-center gap-1 p-1 bg-[#0F151D] border border-[#1B2430] rounded-md overflow-x-auto">
            {tabs.map((t) => {
              const active = category === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setCategory(t.id)}
                  className={`px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
                    active
                      ? 'bg-[#1B2430] text-[#E6EEF5]'
                      : 'text-[#8DA1B5] hover:text-[#E6EEF5]'
                  }`}
                >
                  {t.label}{' '}
                  <span className="font-mono text-[#6B8096] tabular-nums ml-1">{t.count}</span>
                </button>
              );
            })}
          </div>

          <div className="relative w-full md:w-64">
            <Search className="w-4 h-4 text-[#6B8096] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={filterText}
              onChange={(e) => setFilterText(e.target.value)}
              placeholder="Filtrar provedor..."
              aria-label="Filtrar provedor"
              className="w-full h-9 pl-9 pr-3 bg-[#0F151D] border border-[#1B2430] rounded-md text-xs text-[#E6EEF5] placeholder:text-[#5F7388] focus:outline-none focus:border-emerald-500"
            />
          </div>
        </div>

        {/* Providers Grid */}
        {filteredProviders.length === 0 ? (
          <div className="p-10 text-center rounded-lg border border-[#1B2430] bg-[#0F151D]">
            <p className="text-sm text-[#8DA1B5] mb-3">
              Nenhum provedor corresponde ao filtro "{filterText}".
            </p>
            <button
              type="button"
              onClick={() => {
                setCategory('todos');
                setFilterText('');
              }}
              className="px-4 py-2 text-xs font-medium bg-[#1B2430] text-[#E6EEF5] rounded-md hover:bg-[#243040]"
            >
              Mostrar todos os 28 provedores
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {filteredProviders.map((provider) => {
              const targetUrl = provider.buildUrl(sharedQuery.trim());
              const hasQueryReady = Boolean(sharedQuery.trim());

              return (
                <div
                  key={provider.id}
                  className="flex flex-col justify-between p-4 rounded-lg bg-[#0F151D] border border-[#1B2430] hover:border-[#2C3A4C] transition-colors duration-150"
                >
                  <div>
                    <div className="flex items-baseline justify-between gap-3 mb-1.5">
                      <h2 className="text-base font-semibold text-[#E6EEF5] truncate">
                        {provider.name}
                      </h2>
                      <span className="font-mono text-xs text-[#6B8096] tabular-nums shrink-0">
                        {provider.index}
                      </span>
                    </div>

                    <div className="text-xs text-[#8DA1B5] mb-3">
                      <span>{provider.categoryLabel}</span>
                      {provider.supportsQueryParam && (
                        <>
                          <span aria-hidden="true"> · </span>
                          <span className="text-emerald-400">Consulta direta</span>
                        </>
                      )}
                    </div>

                    <p className="text-xs text-[#9BB0C4] leading-relaxed mb-4">
                      {provider.description}
                    </p>
                  </div>

                  <div className="pt-3 border-t border-[#1B2430] flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <a
                        href={targetUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded bg-[#161F2A] border border-[#243040] text-xs font-medium text-[#E6EEF5] hover:border-emerald-500/50 hover:text-emerald-300 transition-colors whitespace-nowrap"
                      >
                        <span>
                          {hasQueryReady && provider.supportsQueryParam ? 'Pesquisar' : 'Abrir'}
                        </span>
                        <ExternalLink className="w-3 h-3" />
                      </a>

                      {provider.builtIn && (
                        <button
                          type="button"
                          onClick={() =>
                            onConsultWithNoct(
                              sharedQuery.trim() || 'Olá NOCT, vamos começar.'
                            )
                          }
                          className="px-3 py-1.5 rounded bg-emerald-500/15 border border-emerald-500/40 text-xs font-medium text-emerald-300 hover:bg-emerald-500/25 transition-colors whitespace-nowrap"
                        >
                          Usar aqui
                        </button>
                      )}
                    </div>

                    {hasQueryReady && !provider.supportsQueryParam && (
                      <button
                        type="button"
                        onClick={() => handleCopyPrompt(provider.id)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded text-xs text-[#8DA1B5] hover:text-[#E6EEF5] hover:bg-[#161F2A] transition-colors whitespace-nowrap"
                      >
                        {copiedId === provider.id ? (
                          <>
                            <Check className="w-3 h-3 text-emerald-400" />
                            <span className="text-emerald-400">Copiado</span>
                          </>
                        ) : (
                          <>
                            <Copy className="w-3 h-3" />
                            <span>Copiar texto</span>
                          </>
                        )}
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
