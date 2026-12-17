import React from 'react';
import { NoctConfig } from '../types/noct';

interface PreferencesPanelProps {
  config: NoctConfig;
  onUpdateConfig: (patch: Partial<NoctConfig>) => void;
}

export const PreferencesPanel: React.FC<PreferencesPanelProps> = ({
  config,
  onUpdateConfig,
}) => {
  const switches: Array<{
    key: keyof Pick<NoctConfig, 'fast3s' | 'direct' | 'learn' | 'webSearch' | 'autoSpeak' | 'crt'>;
    label: string;
    description: string;
  }> = [
    {
      key: 'fast3s',
      label: 'Modo 3s Paralelo',
      description:
        'Se o modelo principal demorar mais de 3 segundos, dispara fallback paralelo no gemini-3.5-flash-lite.',
    },
    {
      key: 'direct',
      label: 'Modo Direto',
      description:
        'Permite conversar naturalmente sem precisar digitar o prefixo "!" antes de cada mensagem.',
    },
    {
      key: 'learn',
      label: 'Modo Aprender Contínuo',
      description:
        'NOCT confirma o fato aprendido e pergunta se deve permanecer registrado na Memória Viva.',
    },
    {
      key: 'webSearch',
      label: 'Busca Web Automática (Google)',
      description:
        'Ativa pesquisa em tempo real com fontes verificadas em todas as mensagens enviadas.',
    },
    {
      key: 'autoSpeak',
      label: 'Leitura em Voz Alta Automática',
      description:
        'Reproduz automaticamente as respostas do NOCT usando síntese de voz pt-BR.',
    },
    {
      key: 'crt',
      label: 'Efeito CRT Retrô',
      description:
        'Aplica linhas sutis de monitor terminal sobre o ambiente sem prejudicar o contraste.',
    },
  ];

  return (
    <div className="flex-1 overflow-y-auto bg-[#090D12] px-4 sm:px-6 lg:px-10 py-8">
      <div className="max-w-3xl mx-auto space-y-8">
        <div>
          <h1 className="text-2xl sm:text-3xl font-semibold text-[#E6EEF5] tracking-tight">
            Preferências do NOCT
          </h1>
          <p className="text-sm text-[#8DA1B5] mt-1">
            Ajuste o perfil de resposta, comportamento de memória e opções de áudio. A conexão com
            o motor Gemini é gerenciada automaticamente pelo servidor.
          </p>
        </div>

        <section className="p-5 rounded-lg bg-[#0F151D] border border-[#1B2430] space-y-5">
          <h2 className="text-sm font-semibold text-[#E6EEF5]">Identidade & Perfil</h2>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label
                htmlFor="cfg-profile"
                className="block text-xs font-medium text-[#8DA1B5] mb-1.5"
              >
                Perfil de Resposta
              </label>
              <select
                id="cfg-profile"
                value={config.profile}
                onChange={(e) =>
                  onUpdateConfig({
                    profile: e.target.value === 'pedagoga' ? 'pedagoga' : 'faixa',
                  })
                }
                className="w-full h-10 bg-[#090D12] border border-[#243040] rounded-md px-3 text-sm text-[#E6EEF5] focus:outline-none focus:border-emerald-500"
              >
                <option value="faixa">Faixa (Padrão RJ / Família)</option>
                <option value="pedagoga">Pedagoga (Aulas / Igreja / Reforço)</option>
              </select>
            </div>

            <div>
              <label
                htmlFor="cfg-persona"
                className="block text-xs font-medium text-[#8DA1B5] mb-1.5"
              >
                Seu Nome / Persona
              </label>
              <input
                id="cfg-persona"
                type="text"
                maxLength={40}
                value={config.personaName}
                onChange={(e) => onUpdateConfig({ personaName: e.target.value })}
                placeholder="Faixa"
                className="w-full h-10 bg-[#090D12] border border-[#243040] rounded-md px-3 text-sm text-[#E6EEF5] focus:outline-none focus:border-emerald-500"
              />
            </div>
          </div>

          <div className="pt-3 border-t border-[#1B2430] text-xs text-[#8DA1B5]">
            Motor ativo no servidor:{' '}
            <span className="font-mono text-emerald-400">gemini-4-hydrogen</span>
            <span aria-hidden="true"> · </span>
            Fallback paralelo:{' '}
            <span className="font-mono text-[#E6EEF5]">gemini-3.5-flash-lite</span>
          </div>
        </section>

        <section className="rounded-lg bg-[#0F151D] border border-[#1B2430] divide-y divide-[#1B2430]">
          {switches.map((item) => {
            const checked = config[item.key];
            return (
              <div
                key={item.key}
                className="p-4 sm:p-5 flex items-center justify-between gap-4"
              >
                <div>
                  <div className="text-sm font-medium text-[#E6EEF5]">{item.label}</div>
                  <p className="text-xs text-[#8DA1B5] mt-0.5">{item.description}</p>
                </div>

                <button
                  type="button"
                  role="switch"
                  aria-checked={checked}
                  onClick={() => onUpdateConfig({ [item.key]: !checked })}
                  className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400 ${
                    checked
                      ? 'bg-emerald-500 border-emerald-400'
                      : 'bg-[#161F2A] border-[#2C3A4C]'
                  }`}
                >
                  <span
                    className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-[#090D12] transition duration-150 ${
                      checked ? 'translate-x-5' : 'translate-x-0.5'
                    }`}
                  />
                </button>
              </div>
            );
          })}
        </section>
      </div>
    </div>
  );
};
