import React, { useEffect, useRef, useState } from 'react';
import {
  Check,
  Copy,
  ExternalLink,
  Globe,
  Mic,
  MicOff,
  Paperclip,
  Send,
  Volume2,
  X,
} from 'lucide-react';
import { MemoryEntry, NoctConfig, PendingAttachment } from '../types/noct';
import { speakText } from '../utils/audio';

interface ChatWorkspaceProps {
  messages: MemoryEntry[];
  config: NoctConfig;
  inputValue: string;
  onInputChange: (val: string) => void;
  attachments: PendingAttachment[];
  onAddFiles: (files: FileList) => void;
  onRemoveAttachment: (id: string) => void;
  onSend: (overrideText?: string) => void;
  isThinking: boolean;
  onToggleConfig: (key: 'direct' | 'learn' | 'webSearch' | 'crt') => void;
  onSendToServido: (queryText: string) => void;
}

interface SpeechRecognitionInstance {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

interface SpeechRecognitionEventLike {
  results: ArrayLike<ArrayLike<{ transcript: string }>>;
}

const STARTER_PROMPTS = [
  {
    label: 'Explicar um tema passo a passo',
    prompt: '!pedagogo Me explique como funciona juros compostos com um exemplo simples do dia a dia.',
  },
  {
    label: 'Buscar na web em tempo real',
    prompt: '!buscar Quais são as principais novidades de inteligência artificial esta semana?',
  },
  {
    label: 'Avaliar opções e riscos',
    prompt: '!bussola Preciso organizar minhas prioridades da semana sem sobrecarga. Como começar?',
  },
  {
    label: 'Ensinar algo para a Memória Viva',
    prompt: '!aprender Guarde que meu horário preferido para estudar em paz é depois das 21h.',
  },
];

export const ChatWorkspace: React.FC<ChatWorkspaceProps> = ({
  messages,
  config,
  inputValue,
  onInputChange,
  attachments,
  onAddFiles,
  onRemoveAttachment,
  onSend,
  isThinking,
  onToggleConfig,
  onSendToServido,
}) => {
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const recognitionRef = useRef<SpeechRecognitionInstance | null>(null);

  const [isRecording, setIsRecording] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages, isThinking]);

  const handleCopy = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      window.setTimeout(() => setCopiedId(null), 1800);
    } catch {
      // Clipboard fallback ignored if blocked
    }
  };

  const toggleMic = () => {
    if (isRecording && recognitionRef.current) {
      recognitionRef.current.stop();
      setIsRecording(false);
      return;
    }

    const win = window as unknown as {
      SpeechRecognition?: new () => SpeechRecognitionInstance;
      webkitSpeechRecognition?: new () => SpeechRecognitionInstance;
    };
    const SpeechRec = win.SpeechRecognition || win.webkitSpeechRecognition;

    if (!SpeechRec) {
      return;
    }

    const rec = new SpeechRec();
    rec.lang = 'pt-BR';
    rec.interimResults = false;
    rec.continuous = false;

    rec.onresult = (event) => {
      const transcript = event.results?.[0]?.[0]?.transcript || '';
      if (transcript) {
        onInputChange(inputValue ? `${inputValue} ${transcript}` : transcript);
      }
    };
    rec.onerror = () => setIsRecording(false);
    rec.onend = () => setIsRecording(false);

    recognitionRef.current = rec;
    setIsRecording(true);
    rec.start();
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      onSend();
    }
  };

  return (
    <div className="flex-1 flex flex-col min-w-0 min-h-0 bg-[#090D12]">
      {/* Mobile quick controls */}
      <div className="lg:hidden border-b border-[#1B2430] bg-[#0B1016] px-4 py-2 flex items-center gap-2 overflow-x-auto shrink-0">
        <button
          type="button"
          onClick={() => onToggleConfig('direct')}
          className={`px-3 py-1.5 text-xs font-medium rounded border whitespace-nowrap shrink-0 ${
            config.direct
              ? 'bg-emerald-500/15 border-emerald-500/50 text-emerald-300'
              : 'bg-[#0F151D] border-[#1B2430] text-[#8DA1B5]'
          }`}
        >
          Modo Direto: {config.direct ? 'On' : 'Off'}
        </button>
        <button
          type="button"
          onClick={() => onToggleConfig('learn')}
          className={`px-3 py-1.5 text-xs font-medium rounded border whitespace-nowrap shrink-0 ${
            config.learn
              ? 'bg-emerald-500/15 border-emerald-500/50 text-emerald-300'
              : 'bg-[#0F151D] border-[#1B2430] text-[#8DA1B5]'
          }`}
        >
          Aprender: {config.learn ? 'On' : 'Off'}
        </button>
        <button
          type="button"
          onClick={() => onToggleConfig('webSearch')}
          className={`px-3 py-1.5 text-xs font-medium rounded border whitespace-nowrap shrink-0 ${
            config.webSearch
              ? 'bg-emerald-500/15 border-emerald-500/50 text-emerald-300'
              : 'bg-[#0F151D] border-[#1B2430] text-[#8DA1B5]'
          }`}
        >
          Busca Web: {config.webSearch ? 'On' : 'Off'}
        </button>
      </div>

      {/* Message stream */}
      <div
        ref={scrollRef}
        className="flex-1 overflow-y-auto px-4 sm:px-6 lg:px-10 py-6 space-y-5"
      >
        {messages.length === 0 ? (
          <div className="max-w-2xl mx-auto py-8 sm:py-12">
            <h1 className="text-2xl sm:text-3xl font-semibold text-[#E6EEF5] tracking-tight mb-3">
              NOCT conectado. Calmo, honesto e sem pressão.
            </h1>
            <p className="text-sm sm:text-base text-[#8DA1B5] leading-relaxed mb-8">
              Lealdade 00_40 ativa. Converse diretamente, use comandos como{' '}
              <code className="font-mono text-emerald-400">!pedagogo</code>,{' '}
              <code className="font-mono text-emerald-400">!bussola</code> ou{' '}
              <code className="font-mono text-emerald-400">!buscar</code>, ou digite{' '}
              <code className="font-mono text-emerald-400">!ajuda</code> para ver todas as opções.
            </p>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {STARTER_PROMPTS.map((item) => (
                <button
                  key={item.label}
                  type="button"
                  onClick={() => onSend(item.prompt)}
                  className="text-left p-4 rounded-lg bg-[#0F151D] border border-[#1B2430] hover:border-emerald-500/40 transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400"
                >
                  <div className="text-sm font-medium text-[#E6EEF5] mb-1">
                    {item.label}
                  </div>
                  <div className="font-mono text-xs text-[#6B8096] line-clamp-2">
                    {item.prompt}
                  </div>
                </button>
              ))}
            </div>
          </div>
        ) : (
          <div className="max-w-3xl mx-auto space-y-4">
            {messages.map((msg) => {
              const isUser = msg.role === 'faixa';
              const isSystem = msg.role === 'sistema';
              const authorLabel = isUser
                ? config.personaName.toUpperCase()
                : isSystem
                  ? 'SISTEMA'
                  : 'NOCT';

              return (
                <article
                  key={msg.id}
                  className={`flex ${isUser ? 'justify-end' : 'justify-start'}`}
                >
                  <div
                    className={`w-full max-w-[90%] sm:max-w-[82%] rounded-lg border px-4 py-3.5 ${
                      isUser
                        ? 'bg-[#121A24] border-[#263242]'
                        : isSystem
                          ? 'bg-[#18150D] border-amber-500/35'
                          : 'bg-[#0D1714] border-emerald-500/30'
                    }`}
                  >
                    {/* Unboxed metadata header */}
                    <div className="flex items-center justify-between gap-4 pb-2 mb-2.5 border-b border-[#1B2430]">
                      <div className="flex items-center gap-2 text-xs text-[#8DA1B5]">
                        <span
                          className={`font-mono font-semibold ${
                            isUser
                              ? 'text-[#E6EEF5]'
                              : isSystem
                                ? 'text-amber-400'
                                : 'text-emerald-400'
                          }`}
                        >
                          {authorLabel}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono tabular-nums">{msg.data}</span>
                        {msg.model && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="font-mono text-[#6B8096]">
                              {msg.model}
                              {msg.fallback ? ' (3s paralelo)' : ''}
                            </span>
                          </>
                        )}
                      </div>

                      <div className="flex items-center gap-1 shrink-0">
                        {msg.role === 'luna' && (
                          <button
                            type="button"
                            onClick={() => speakText(msg.text)}
                            title="Ouvir resposta"
                            aria-label="Ouvir resposta"
                            className="p-1.5 rounded text-[#8DA1B5] hover:text-[#E6EEF5] hover:bg-[#1B2430] transition-colors"
                          >
                            <Volume2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => handleCopy(msg.id, msg.text)}
                          title="Copiar texto"
                          aria-label="Copiar texto"
                          className="p-1.5 rounded text-[#8DA1B5] hover:text-[#E6EEF5] hover:bg-[#1B2430] transition-colors"
                        >
                          {copiedId === msg.id ? (
                            <Check className="w-3.5 h-3.5 text-emerald-400" />
                          ) : (
                            <Copy className="w-3.5 h-3.5" />
                          )}
                        </button>
                        {!isSystem && (
                          <button
                            type="button"
                            onClick={() => onSendToServido(msg.text)}
                            title="Abrir texto no diretório Servido"
                            aria-label="Abrir texto no diretório Servido"
                            className="p-1.5 rounded text-[#8DA1B5] hover:text-emerald-400 hover:bg-[#1B2430] transition-colors"
                          >
                            <ExternalLink className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>

                    {msg.attachmentNames && msg.attachmentNames.length > 0 && (
                      <div className="text-xs font-mono text-[#8DA1B5] mb-2">
                        Anexos: {msg.attachmentNames.join(' · ')}
                      </div>
                    )}

                    <div className="text-sm text-[#E6EEF5] leading-relaxed whitespace-pre-wrap break-words">
                      {msg.text}
                    </div>

                    {msg.sources && msg.sources.length > 0 && (
                      <div className="mt-3 pt-2.5 border-t border-[#1B2430]">
                        <div className="flex items-center gap-1.5 text-xs text-[#8DA1B5] mb-1.5">
                          <Globe className="w-3.5 h-3.5 text-emerald-400" />
                          <span>Fontes verificadas na web</span>
                        </div>
                        <ul className="space-y-1">
                          {msg.sources.map((src) => (
                            <li key={src.uri}>
                              <a
                                href={src.uri}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1.5 text-xs text-emerald-400 hover:text-emerald-300 underline underline-offset-2 break-all"
                              >
                                <span>{src.title}</span>
                                <ExternalLink className="w-3 h-3 shrink-0" />
                              </a>
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </div>
                </article>
              );
            })}

            {isThinking && (
              <div className="flex justify-start">
                <div className="rounded-lg border border-emerald-500/30 bg-[#0D1714] px-4 py-3 text-xs font-mono text-emerald-300">
                  {config.webSearch
                    ? 'NOCT consultando busca na web e organizando a resposta...'
                    : 'NOCT organizando o raciocínio...'}
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Composer */}
      <div className="border-t border-[#1B2430] bg-[#0F151D] px-4 sm:px-6 lg:px-10 py-3.5 shrink-0">
        <div className="max-w-3xl mx-auto">
          {attachments.length > 0 && (
            <div className="flex flex-wrap gap-2 mb-2.5">
              {attachments.map((att) => (
                <div
                  key={att.id}
                  className="flex items-center gap-2 px-2.5 py-1.5 rounded bg-[#161F2A] border border-[#243040] text-xs text-[#E6EEF5]"
                >
                  {att.previewUrl && (
                    <img
                      src={att.previewUrl}
                      alt={att.name}
                      referrerPolicy="no-referrer"
                      className="w-5 h-5 rounded object-cover"
                    />
                  )}
                  <span className="max-w-[160px] truncate font-mono">{att.name}</span>
                  <button
                    type="button"
                    onClick={() => onRemoveAttachment(att.id)}
                    aria-label={`Remover ${att.name}`}
                    className="text-[#8DA1B5] hover:text-[#E6EEF5]"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}

          <div className="flex items-end gap-2">
            <input
              ref={fileInputRef}
              type="file"
              multiple
              accept="image/*,.txt,.csv,.json,.md"
              className="hidden"
              onChange={(e) => {
                if (e.target.files) {
                  onAddFiles(e.target.files);
                  e.target.value = '';
                }
              }}
            />

            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              title="Anexar arquivo ou imagem"
              aria-label="Anexar arquivo ou imagem"
              className="h-11 w-11 shrink-0 flex items-center justify-center rounded-md bg-[#161F2A] border border-[#243040] text-[#8DA1B5] hover:text-[#E6EEF5] hover:border-[#324358] transition-colors"
            >
              <Paperclip className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={toggleMic}
              title={isRecording ? 'Parar ditado' : 'Ditado por voz'}
              aria-label={isRecording ? 'Parar ditado' : 'Ditado por voz'}
              className={`h-11 w-11 shrink-0 flex items-center justify-center rounded-md border transition-colors ${
                isRecording
                  ? 'bg-amber-500/20 border-amber-400 text-amber-300'
                  : 'bg-[#161F2A] border-[#243040] text-[#8DA1B5] hover:text-[#E6EEF5] hover:border-[#324358]'
              }`}
            >
              {isRecording ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
            </button>

            <textarea
              ref={textareaRef}
              rows={1}
              value={inputValue}
              onChange={(e) => onInputChange(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder={
                config.direct
                  ? 'Escreva sua mensagem para o NOCT ou use !ajuda...'
                  : 'Use !pergunta, !buscar, !pedagogo ou ative o Modo Direto...'
              }
              className="flex-1 min-h-[44px] max-h-36 bg-[#090D12] text-[#E6EEF5] placeholder:text-[#5F7388] border border-[#243040] rounded-md px-3.5 py-2.5 text-sm resize-y focus:outline-none focus:border-emerald-500"
            />

            <button
              type="button"
              disabled={isThinking}
              onClick={() => onSend()}
              className="h-11 px-4 sm:px-5 shrink-0 inline-flex items-center gap-2 rounded-md bg-emerald-500 text-[#06120D] font-semibold text-sm hover:bg-emerald-400 disabled:opacity-50 disabled:cursor-not-allowed transition-colors whitespace-nowrap"
            >
              <Send className="w-4 h-4" />
              <span className="hidden sm:inline">Enviar</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
