import React from 'react';
import { NoctConfig } from '../types/noct';

interface CommandSidebarProps {
  config: NoctConfig;
  memoryCount: number;
  onToggleConfig: (key: 'direct' | 'learn' | 'webSearch' | 'crt') => void;
  onInsertCommand: (cmd: string) => void;
  onOpenMemory: () => void;
}

const COMMANDS: Array<{ cmd: string; desc: string }> = [
  { cmd: '!pergunta ', desc: 'Pergunta direta' },
  { cmd: '!buscar ', desc: 'Pesquisa web em tempo real' },
  { cmd: '!pedagogo ', desc: 'Explicação passo a passo' },
  { cmd: '!bussola ', desc: 'Direção, opções e riscos' },
  { cmd: '!aprender ', desc: 'Ensinar fato à Memória Viva' },
  { cmd: '!estrategia ', desc: 'Plano em etapas' },
  { cmd: '!psicologia ', desc: 'Análise acolhedora' },
  { cmd: '!codigo ', desc: 'Código pronto e limpo' },
  { cmd: '!matematica ', desc: 'Cálculo passo a passo' },
  { cmd: '!blindagem ', desc: 'Proteção e limites seguros' },
  { cmd: '!ajuda', desc: 'Listar comandos no chat' },
];

export const CommandSidebar: React.FC<CommandSidebarProps> = ({
  config,
  memoryCount,
  onToggleConfig,
  onInsertCommand,
  onOpenMemory,
}) => {
  const toggles: Array<{
    key: 'direct' | 'learn' | 'webSearch' | 'crt';
    label: string;
    hint: string;
    active: boolean;
  }> = [
    {
      key: 'direct',
      label: 'Modo Direto',
      hint: 'Responder sem exigir "!"',
      active: config.direct,
    },
    {
      key: 'learn',
      label: 'Modo Aprender',
      hint: 'Confirmar e guardar fatos',
      active: config.learn,
    },
    {
      key: 'webSearch',
      label: 'Busca Web (Google)',
      hint: 'Fontes reais na resposta',
      active: config.webSearch,
    },
    {
      key: 'crt',
      label: 'Efeito CRT',
      hint: 'Varredura retrô sutil',
      active: config.crt,
    },
  ];

  return (
    <aside className="hidden lg:flex w-[264px] shrink-0 flex-col border-r border-[#1B2430] bg-[#0B1016] p-4 gap-6 overflow-y-auto">
      <section>
        <h2 className="text-xs font-semibold text-[#8DA1B5] mb-3">Modos da Sessão</h2>
        <div className="flex flex-col gap-2">
          {toggles.map((item) => (
            <button
              key={item.key}
              type="button"
              onClick={() => onToggleConfig(item.key)}
              aria-pressed={item.active}
              className={`w-full text-left px-3 py-2.5 rounded-md border transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400 ${
                item.active
                  ? 'bg-emerald-500/10 border-emerald-500/40 text-[#E6EEF5]'
                  : 'bg-[#0F151D] border-[#1B2430] text-[#8DA1B5] hover:border-[#2A3748] hover:text-[#E6EEF5]'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium whitespace-nowrap truncate">
                  {item.label}
                </span>
                <span
                  className={`font-mono text-[11px] shrink-0 ${
                    item.active ? 'text-emerald-400' : 'text-[#6B8096]'
                  }`}
                >
                  {item.active ? 'Ativo' : 'Off'}
                </span>
              </div>
              <p className="text-[11px] text-[#6B8096] mt-0.5">{item.hint}</p>
            </button>
          ))}
        </div>
      </section>

      <section className="border-t border-[#1B2430] pt-5">
        <h2 className="text-xs font-semibold text-[#8DA1B5] mb-2.5">Atalhos de Comando</h2>
        <div className="flex flex-col gap-1">
          {COMMANDS.map((c) => (
            <button
              key={c.cmd}
              type="button"
              onClick={() => onInsertCommand(c.cmd)}
              className="w-full text-left px-2.5 py-2 rounded hover:bg-[#131B25] transition-colors duration-150 group focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400"
            >
              <div className="font-mono text-xs text-emerald-400 group-hover:text-emerald-300">
                {c.cmd.trim()}
              </div>
              <div className="text-[11px] text-[#6B8096]">{c.desc}</div>
            </button>
          ))}
        </div>
      </section>

      <section className="mt-auto border-t border-[#1B2430] pt-4">
        <div className="flex items-baseline justify-between mb-2">
          <span className="text-xs font-medium text-[#8DA1B5]">Memória Viva</span>
          <span className="font-mono text-xs text-[#E6EEF5] tabular-nums">
            {memoryCount} / 500
          </span>
        </div>
        <div className="w-full h-1.5 bg-[#161F2A] rounded-full overflow-hidden mb-3">
          <div
            className="h-full bg-emerald-500 transition-all duration-300"
            style={{ width: `${Math.min(100, (memoryCount / 500) * 100)}%` }}
          />
        </div>
        <button
          type="button"
          onClick={onOpenMemory}
          className="w-full py-2 px-3 text-xs font-medium text-[#E6EEF5] bg-[#0F151D] border border-[#1B2430] rounded-md hover:border-[#2C3A4C] transition-colors duration-150 whitespace-nowrap"
        >
          Gerenciar Memória
        </button>
      </section>
    </aside>
  );
};
