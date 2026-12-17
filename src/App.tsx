import React, { useCallback, useEffect, useState } from 'react';
import { BridgeHub } from './components/BridgeHub';
import { ChatWorkspace } from './components/ChatWorkspace';
import { CommandSidebar } from './components/CommandSidebar';
import { MemoryManager } from './components/MemoryManager';
import { PreferencesPanel } from './components/PreferencesPanel';
import { ServidoHub } from './components/ServidoHub';
import { TopBar } from './components/TopBar';
import {
  MemoryEntry,
  NoctConfig,
  NoctMode,
  PendingAttachment,
  WorkspaceTab,
} from './types/noct';
import { speakText } from './utils/audio';

const CFG_STORAGE_KEY = 'noct_cfg_v12';
const MEM_STORAGE_KEY = 'noct_mem_v12';

const DEFAULT_CONFIG: NoctConfig = {
  profile: 'faixa',
  personaName: 'Faixa',
  fast3s: true,
  crt: false,
  direct: true,
  learn: false,
  webSearch: false,
  autoSpeak: false,
};

const HELP_TEXT = [
  'Comandos disponíveis no NOCT:',
  '• !pergunta <mensagem> — pergunta direta ao NOCT',
  '• !buscar <pesquisa> — consulta na web em tempo real com fontes',
  '• !pedagogo <tema> — ensino em passos curtos com exemplo prático',
  '• !bussola <dúvida> — avalia prioridades, opções, riscos e direção',
  '• !aprender <fato> — registra e confirma aprendizado na Memória Viva',
  '• !estrategia <tema> — plano em etapas com critério de parada',
  '• !psicologia <tema> — análise respeitosa com ação prática',
  '• !codigo <pedido> — código pronto, limpo e executável',
  '• !matematica <conta> — resolução passo a passo',
  '• !blindagem <risco> — proteção, limites e recuo seguro',
  '• !backup — baixa cópia JSON da Memória Viva',
  '• !limpar — abre o gerenciador para limpar a memória',
].join('\n');

function nowTimeLabel(): string {
  return new Date().toLocaleTimeString('pt-BR', {
    hour: '2-digit',
    minute: '2-digit',
  });
}

function makeId(prefix: string): string {
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
}

function loadInitialConfig(): NoctConfig {
  try {
    const raw = localStorage.getItem(CFG_STORAGE_KEY);
    if (!raw) return DEFAULT_CONFIG;
    const parsed = JSON.parse(raw) as Partial<NoctConfig>;
    return {
      ...DEFAULT_CONFIG,
      ...parsed,
      personaName: parsed.personaName || 'Faixa',
    };
  } catch {
    return DEFAULT_CONFIG;
  }
}

function loadInitialMemory(): MemoryEntry[] {
  try {
    const raw = localStorage.getItem(MEM_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.slice(-500) : [];
  } catch {
    return [];
  }
}

export default function App() {
  const [activeTab, setActiveTab] = useState<WorkspaceTab>('chat');
  const [config, setConfig] = useState<NoctConfig>(loadInitialConfig);
  const [memory, setMemory] = useState<MemoryEntry[]>(loadInitialMemory);
  const [inputValue, setInputValue] = useState('');
  const [attachments, setAttachments] = useState<PendingAttachment[]>([]);
  const [isThinking, setIsThinking] = useState(false);
  const [servidoQuery, setServidoQuery] = useState('');

  useEffect(() => {
    try {
      localStorage.setItem(CFG_STORAGE_KEY, JSON.stringify(config));
    } catch {
      // Ignore storage quota issues
    }
  }, [config]);

  useEffect(() => {
    try {
      const capped = memory.slice(-500);
      localStorage.setItem(MEM_STORAGE_KEY, JSON.stringify(capped));
    } catch {
      // Ignore storage quota issues
    }
  }, [memory]);

  const appendMemory = useCallback((entry: Omit<MemoryEntry, 'id' | 'data'>) => {
    const next: MemoryEntry = {
      ...entry,
      id: makeId(entry.role),
      data: nowTimeLabel(),
    };
    setMemory((prev) => [...prev, next].slice(-500));
    return next;
  }, []);

  const exportMemory = useCallback(
    (mode: 'full' | 'context30') => {
      const slice = mode === 'context30' ? memory.slice(-30) : memory;
      const blob = new Blob([JSON.stringify(slice, null, 2)], {
        type: 'application/json',
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download =
        mode === 'context30'
          ? `noct_memoria_30_${new Date().toISOString().slice(0, 10)}.json`
          : `noct_memoria_completa_${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    },
    [memory]
  );

  const handleUpdateConfig = useCallback((patch: Partial<NoctConfig>) => {
    setConfig((prev) => ({ ...prev, ...patch }));
  }, []);

  const handleToggleConfig = useCallback(
    (key: 'direct' | 'learn' | 'webSearch' | 'crt') => {
      setConfig((prev) => ({ ...prev, [key]: !prev[key] }));
    },
    []
  );

  const handleAddFiles = useCallback((files: FileList) => {
    Array.from(files).forEach((file) => {
      const id = makeId('att');
      if (file.type.startsWith('image/')) {
        const reader = new FileReader();
        reader.onload = () => {
          const dataUrl = String(reader.result || '');
          const base64 = dataUrl.includes(',') ? dataUrl.split(',')[1] : dataUrl;
          setAttachments((prev) => [
            ...prev,
            {
              id,
              name: file.name,
              mimeType: file.type,
              dataBase64: base64,
              previewUrl: dataUrl,
            },
          ]);
        };
        reader.readAsDataURL(file);
      } else {
        const reader = new FileReader();
        reader.onload = () => {
          setAttachments((prev) => [
            ...prev,
            {
              id,
              name: file.name,
              mimeType: file.type || 'text/plain',
              textContent: String(reader.result || ''),
            },
          ]);
        };
        reader.readAsText(file);
      }
    });
  }, []);

  const handleSend = useCallback(
    async (overrideText?: string, forceWebSearch = false) => {
      if (isThinking) return;
      const rawText = (overrideText !== undefined ? overrideText : inputValue).trim();
      const currentAtts = overrideText !== undefined ? [] : attachments;

      if (!rawText && currentAtts.length === 0) return;

      if (overrideText === undefined) {
        setInputValue('');
        setAttachments([]);
      }

      const attachmentNames = currentAtts.map((a) => a.name);
      const userEntry = appendMemory({
        role: 'faixa',
        text: rawText || '(anexo enviado)',
        attachmentNames: attachmentNames.length > 0 ? attachmentNames : undefined,
      });

      // Local utility commands
      if (rawText === '!ajuda') {
        appendMemory({ role: 'sistema', text: HELP_TEXT });
        return;
      }
      if (rawText === '!backup') {
        exportMemory('full');
        appendMemory({
          role: 'sistema',
          text: 'Backup JSON da Memória Viva gerado para download.',
        });
        return;
      }
      if (rawText === '!limpar') {
        setActiveTab('memory');
        appendMemory({
          role: 'sistema',
          text: 'Abrindo Memória Viva para confirmação de limpeza.',
        });
        return;
      }

      // Parse command prefix
      let mode: NoctMode = 'normal';
      let prompt = rawText;
      let useSearch = forceWebSearch || config.webSearch;

      const commandMap: Array<{ prefix: string; mode: NoctMode }> = [
        { prefix: '!pedagogo ', mode: 'pedagogo' },
        { prefix: '!bussola ', mode: 'bussola' },
        { prefix: '!aprender ', mode: 'aprender' },
        { prefix: '!estrategia ', mode: 'estrategia' },
        { prefix: '!psicologia ', mode: 'psicologia' },
        { prefix: '!codigo ', mode: 'code' },
        { prefix: '!matematica ', mode: 'matematica' },
        { prefix: '!blindagem ', mode: 'blindagem' },
        { prefix: '!buscar ', mode: 'buscar' },
      ];

      for (const item of commandMap) {
        if (rawText.startsWith(item.prefix)) {
          mode = item.mode;
          prompt = rawText.slice(item.prefix.length).trim();
          if (item.mode === 'buscar') {
            useSearch = true;
          }
          break;
        }
      }

      if (rawText.startsWith('!pergunta ')) {
        prompt = rawText.slice('!pergunta '.length).trim();
      }

      if (config.learn && mode === 'normal') {
        mode = 'aprender';
      }

      if (
        mode === 'normal' &&
        !config.direct &&
        !rawText.startsWith('!') &&
        currentAtts.length === 0 &&
        !forceWebSearch
      ) {
        appendMemory({
          role: 'sistema',
          text: 'Modo Direto desligado. Use um comando (ex: !pergunta ou !buscar) ou ative o Modo Direto na barra lateral.',
        });
        return;
      }

      setIsThinking(true);

      try {
        const contextSlice = [...memory, userEntry]
          .filter((m) => m.role === 'faixa' || m.role === 'luna')
          .slice(-30);

        const res = await fetch('/api/chat', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            prompt,
            mode,
            profile: config.profile,
            personaName: config.personaName || 'Faixa',
            useSearch,
            fast3s: config.fast3s,
            memoryContext: contextSlice,
            attachments: currentAtts.map((a) => ({
              name: a.name,
              mimeType: a.mimeType,
              dataBase64: a.dataBase64,
              textContent: a.textContent,
            })),
          }),
        });

        const data = await res.json();
        if (!res.ok) {
          throw new Error(data?.error || `Erro HTTP ${res.status}`);
        }

        appendMemory({
          role: 'luna',
          text: data.answer,
          model: data.model,
          fallback: Boolean(data.fallback),
          sources: Array.isArray(data.sources) ? data.sources : undefined,
        });

        if (config.autoSpeak) {
          speakText(data.answer);
        }
      } catch (err: unknown) {
        const message = err instanceof Error ? err.message : 'Falha ao consultar o servidor.';
        appendMemory({
          role: 'sistema',
          text: `Erro de comunicação: ${message}`,
        });
      } finally {
        setIsThinking(false);
      }
    },
    [appendMemory, attachments, config, exportMemory, inputValue, isThinking, memory]
  );

  const handleConsultFromServido = useCallback(
    (query: string) => {
      setActiveTab('chat');
      void handleSend(`!buscar ${query}`, true);
    },
    [handleSend]
  );

  const handleSendToServido = useCallback((queryText: string) => {
    setServidoQuery(queryText);
    setActiveTab('servido');
  }, []);

  return (
    <div className="relative h-screen w-screen overflow-hidden flex flex-col bg-[#090D12] text-[#E6EEF5]">
      {config.crt && (
        <div aria-hidden="true" className="fixed inset-0 pointer-events-none z-50 crt-scanlines" />
      )}

      <TopBar
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        onExportBackup={() => exportMemory('full')}
        memoryCount={memory.length}
      />

      <main className="flex-1 flex min-h-0 overflow-hidden">
        {activeTab === 'chat' && (
          <>
            <CommandSidebar
              config={config}
              memoryCount={memory.length}
              onToggleConfig={handleToggleConfig}
              onInsertCommand={(cmd) => setInputValue(cmd)}
              onOpenMemory={() => setActiveTab('memory')}
            />
            <ChatWorkspace
              messages={memory}
              config={config}
              inputValue={inputValue}
              onInputChange={setInputValue}
              attachments={attachments}
              onAddFiles={handleAddFiles}
              onRemoveAttachment={(id) =>
                setAttachments((prev) => prev.filter((a) => a.id !== id))
              }
              onSend={(override) => void handleSend(override)}
              isThinking={isThinking}
              onToggleConfig={handleToggleConfig}
              onSendToServido={handleSendToServido}
            />
          </>
        )}

        {activeTab === 'bridge' && (
          <BridgeHub personaName={config.personaName || 'Faixa'} />
        )}

        {activeTab === 'servido' && (
          <ServidoHub
            sharedQuery={servidoQuery}
            onSharedQueryChange={setServidoQuery}
            onConsultWithNoct={handleConsultFromServido}
          />
        )}

        {activeTab === 'memory' && (
          <MemoryManager
            memory={memory}
            personaName={config.personaName || 'Faixa'}
            onDeleteEntry={(id) => setMemory((prev) => prev.filter((m) => m.id !== id))}
            onClearAll={() => setMemory([])}
            onExport={exportMemory}
            onImport={(entries) => setMemory((prev) => [...prev, ...entries].slice(-500))}
            onGoToChat={() => setActiveTab('chat')}
          />
        )}

        {activeTab === 'settings' && (
          <PreferencesPanel config={config} onUpdateConfig={handleUpdateConfig} />
        )}
      </main>
    </div>
  );
}
