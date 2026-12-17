import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  BridgeAgent,
  BridgeMessage,
  BridgeStatusResponse,
  GroundingSource,
  SharedMemoryFact,
} from '../types/noct';

interface BridgeHubProps {
  personaName: string;
}

const ORIGIN_LABELS: Record<BridgeMessage['origin'], string> = {
  'apk-live': 'APK Celular',
  'web-console': 'Console Web',
  'server-relay': 'Relé Servidor',
};

function formatClock(ts: number | null): string {
  if (!ts) return 'Nunca';
  return new Date(ts).toLocaleTimeString('pt-BR', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

function buildKotlinBridgeSnippet(baseUrl: string, tokenRequired: boolean): string {
  const tokenLine = tokenRequired
    ? '    private const val BRIDGE_TOKEN = "COLE_SUA_SENHA_BRIDGE_TOKEN"'
    : '    private const val BRIDGE_TOKEN = "" // Opcional: preencha se ativar BRIDGE_TOKEN';
  return `// Cole como BridgeClient.kt em com.faixa.luna0048 (Alababa),
// com.faixa.javisfull (Javis) ou no projeto do Frederico.
// Usa apenas HttpURLConnection nativo do Android sobre HTTPS.

import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL

object BridgeClient {
    private const val BASE_URL = "${baseUrl}/api/bridge"
${tokenLine}

    private fun applyAuth(conn: HttpURLConnection) {
        if (BRIDGE_TOKEN.isNotBlank()) {
            conn.setRequestProperty("Authorization", "Bearer $BRIDGE_TOKEN")
        }
    }

    suspend fun register(agentId: String, packageId: String, version: String = "1.0") =
        withContext(Dispatchers.IO) {
            val payload = JSONObject()
                .put("agentId", agentId)
                .put("packageId", packageId)
                .put("version", version)
                .put("platform", "Android APK")
            postJson("$BASE_URL/register", payload)
        }

    // Conexao extra caso a chamada direta do celular falhe por ruido ou timeout
    suspend fun backupRelay(agentId: String, prompt: String, useSearch: Boolean = false): String =
        withContext(Dispatchers.IO) {
            val payload = JSONObject()
                .put("agentId", agentId)
                .put("prompt", prompt)
                .put("useSearch", useSearch)
                .put("fromApk", true)
            val res = postJson("$BASE_URL/relay", payload)
            res.optString("answer", "")
        }

    // Envia recado para outro agente (alababa, javis, frederico, noct ou all)
    suspend fun sendMessage(from: String, to: String, text: String, autoNoct: Boolean = false) =
        withContext(Dispatchers.IO) {
            val payload = JSONObject()
                .put("from", from)
                .put("to", to)
                .put("text", text)
                .put("origin", "apk-live")
                .put("autoRespondByNoct", autoNoct)
            postJson("$BASE_URL/send", payload)
        }

    // Busca mensagens novas para este agente + memoria compartilhada da rede
    suspend fun pollInbox(agentId: String, sinceMs: Long = 0L): JSONObject =
        withContext(Dispatchers.IO) {
            val url = URL("$BASE_URL/inbox/$agentId?since=$sinceMs&markRead=1&heartbeat=1")
            val conn = (url.openConnection() as HttpURLConnection).apply {
                requestMethod = "GET"
                connectTimeout = 8000
                readTimeout = 10000
                applyAuth(this)
            }
            val code = conn.responseCode
            val stream = if (code in 200..299) conn.inputStream else conn.errorStream
            val body = stream?.bufferedReader()?.use { it.readText() } ?: "{}"
            conn.disconnect()
            JSONObject(body)
        }

    private fun postJson(endpoint: String, body: JSONObject): JSONObject {
        val conn = (URL(endpoint).openConnection() as HttpURLConnection).apply {
            requestMethod = "POST"
            connectTimeout = 10000
            readTimeout = 30000
            doOutput = true
            setRequestProperty("Content-Type", "application/json; charset=UTF-8")
            applyAuth(this)
        }
        conn.outputStream.use { it.write(body.toString().toByteArray(Charsets.UTF_8)) }
        val code = conn.responseCode
        val stream = if (code in 200..299) conn.inputStream else conn.errorStream
        val text = stream?.bufferedReader()?.use { it.readText() } ?: "{}"
        conn.disconnect()
        val parsed = JSONObject(text)
        if (code !in 200..299) {
            throw RuntimeException(parsed.optString("error", "Erro HTTP $code"))
        }
        return parsed
    }
}`;
}

export const BridgeHub: React.FC<BridgeHubProps> = ({ personaName }) => {
  const [agents, setAgents] = useState<BridgeAgent[]>([]);
  const [messages, setMessages] = useState<BridgeMessage[]>([]);
  const [sharedMemory, setSharedMemory] = useState<SharedMemoryFact[]>([]);
  const [sseConnected, setSseConnected] = useState(false);
  const [loadingInitial, setLoadingInitial] = useState(true);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // Auth session state (held strictly in React memory)
  const [tokenRequired, setTokenRequired] = useState(false);
  const [bridgeToken, setBridgeToken] = useState('');
  const [tokenInput, setTokenInput] = useState('');
  const [unlocked, setUnlocked] = useState(false);

  // Direct message composer state
  const [fromAgent, setFromAgent] = useState('faixa');
  const [toAgent, setToAgent] = useState('all');
  const [directText, setDirectText] = useState('');
  const [autoReplyNoct, setAutoReplyNoct] = useState(false);
  const [sendingDirect, setSendingDirect] = useState(false);

  // Autonomous chain state
  const [chainTopic, setChainTopic] = useState('');
  const [chainUseSearch, setChainUseSearch] = useState(false);
  const [runningChain, setRunningChain] = useState(false);

  // Extra connection tunnel tester
  const [relayAgent, setRelayAgent] = useState('alababa');
  const [relayPrompt, setRelayPrompt] = useState('');
  const [relaySearch, setRelaySearch] = useState(false);
  const [runningRelay, setRunningRelay] = useState(false);
  const [relayOutput, setRelayOutput] = useState<{
    answer: string;
    model: string;
    sources: GroundingSource[];
  } | null>(null);

  // Shared memory form
  const [factText, setFactText] = useState('');
  const [factTag, setFactTag] = useState('Sistema');
  const [savingFact, setSavingFact] = useState(false);

  // Integration tab selector
  const [snippetTab, setSnippetTab] = useState<'kotlin' | 'curl'>('kotlin');

  const originUrl = useMemo(() => {
    if (typeof window !== 'undefined' && window.location?.origin) {
      return window.location.origin;
    }
    return '';
  }, []);

  const authHeaders = useMemo<Record<string, string>>(() => {
    const headers: Record<string, string> = {};
    if (bridgeToken) {
      headers.Authorization = `Bearer ${bridgeToken}`;
    }
    return headers;
  }, [bridgeToken]);

  const kotlinCode = useMemo(
    () => buildKotlinBridgeSnippet(originUrl, tokenRequired),
    [originUrl, tokenRequired]
  );

  const curlCode = useMemo(() => {
    const authFlag = tokenRequired ? ' \\\n  -H "Authorization: Bearer SEU_BRIDGE_TOKEN"' : '';
    return `# 1. Registrar agente do celular (Alababa / Javis / Frederico)\ncurl -X POST "${originUrl}/api/bridge/register" \\\n  -H "Content-Type: application/json"${authFlag} \\\n  -d '{"agentId":"alababa","packageId":"com.faixa.luna0048","version":"3.4.4"}'\n\n# 2. Usar Conexao Extra (Tunel Backup)\ncurl -X POST "${originUrl}/api/bridge/relay" \\\n  -H "Content-Type: application/json"${authFlag} \\\n  -d '{"agentId":"javis","prompt":"Status da rede e resumo rapido","fromApk":true}'\n\n# 3. Ler caixa de entrada do agente + memoria compartilhada\ncurl${tokenRequired ? ' -H "Authorization: Bearer SEU_BRIDGE_TOKEN"' : ''} "${originUrl}/api/bridge/inbox/alababa?heartbeat=1&markRead=1"`;
  }, [originUrl, tokenRequired]);

  const loadSnapshot = useCallback(
    async (explicitToken?: string) => {
      const tokenToUse = explicitToken !== undefined ? explicitToken : bridgeToken;
      const headers: Record<string, string> = tokenToUse
        ? { Authorization: `Bearer ${tokenToUse}` }
        : {};
      try {
        const res = await fetch('/api/bridge/status', { headers });
        const data = (await res.json()) as BridgeStatusResponse & { error?: string };
        if (res.status === 401 || res.status === 403) {
          setTokenRequired(true);
          setUnlocked(false);
          setErrorBanner(
            explicitToken !== undefined
              ? 'Senha incorreta. Use a mesma senha salva em BRIDGE_TOKEN.'
              : null
          );
          return false;
        }
        if (!res.ok) {
          throw new Error(data?.error || `Erro HTTP ${res.status}`);
        }
        setTokenRequired(Boolean(data.tokenRequired));
        setUnlocked(true);
        setAgents(data.agents || []);
        setMessages(data.messages || []);
        setSharedMemory(data.sharedMemory || []);
        setErrorBanner(null);
        return true;
      } catch (err: unknown) {
        setErrorBanner(err instanceof Error ? err.message : 'Falha ao carregar estado da ponte.');
        return false;
      } finally {
        setLoadingInitial(false);
      }
    },
    [bridgeToken]
  );

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const metaRes = await fetch('/api/bridge/meta');
        if (metaRes.ok) {
          const meta = (await metaRes.json()) as { tokenRequired?: boolean };
          if (!active) return;
          const required = Boolean(meta.tokenRequired);
          setTokenRequired(required);
          if (required && !bridgeToken) {
            setUnlocked(false);
            setLoadingInitial(false);
            return;
          }
        }
      } catch {
        // Fall through to status check
      }
      if (active) {
        void loadSnapshot();
      }
    })();
    return () => {
      active = false;
    };
  }, [bridgeToken, loadSnapshot]);

  useEffect(() => {
    if (tokenRequired && !unlocked) return;

    const controller = new AbortController();
    let active = true;

    const connectStream = async () => {
      try {
        const res = await fetch('/api/bridge/events', {
          headers: authHeaders,
          signal: controller.signal,
        });
        if (!res.ok || !res.body) {
          setSseConnected(false);
          return;
        }
        setSseConnected(true);
        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let buffer = '';

        while (active) {
          const { value, done } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          const frames = buffer.split('\n\n');
          buffer = frames.pop() || '';

          for (const frame of frames) {
            if (!frame.trim() || frame.startsWith(':')) continue;
            let eventName = 'message';
            let dataLine = '';
            for (const line of frame.split('\n')) {
              if (line.startsWith('event:')) eventName = line.slice(6).trim();
              else if (line.startsWith('data:')) dataLine += line.slice(5).trim();
            }
            if (!dataLine) continue;
            try {
              const payload = JSON.parse(dataLine);
              if (eventName === 'init') {
                const initData = payload as BridgeStatusResponse;
                setAgents(initData.agents || []);
                setMessages(initData.messages || []);
                setSharedMemory(initData.sharedMemory || []);
                setLoadingInitial(false);
              } else if (eventName === 'agents') {
                setAgents(payload as BridgeAgent[]);
              } else if (eventName === 'message') {
                const msg = payload as BridgeMessage;
                setMessages((prev) =>
                  prev.some((m) => m.id === msg.id) ? prev : [...prev, msg].slice(-120)
                );
              } else if (eventName === 'memory') {
                setSharedMemory(payload as SharedMemoryFact[]);
              }
            } catch {
              // Ignore malformed SSE JSON frame
            }
          }
        }
      } catch {
        if (active) setSseConnected(false);
      }
    };

    void connectStream();
    return () => {
      active = false;
      controller.abort();
      setSseConnected(false);
    };
  }, [authHeaders, tokenRequired, unlocked]);

  const handleUnlock = async (e: React.FormEvent) => {
    e.preventDefault();
    const candidate = tokenInput.trim();
    if (!candidate) return;
    setLoadingInitial(true);
    const ok = await loadSnapshot(candidate);
    if (ok) {
      setBridgeToken(candidate);
      setTokenInput('');
    }
  };

  const handleCopy = (id: string, text: string) => {
    navigator.clipboard?.writeText(text).catch(() => {});
    setCopiedId(id);
    setTimeout(() => setCopiedId((curr) => (curr === id ? null : curr)), 2000);
  };

  const handleSendDirect = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = directText.trim();
    if (!trimmed || sendingDirect) return;

    setSendingDirect(true);
    setErrorBanner(null);
    try {
      const res = await fetch('/api/bridge/send', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...authHeaders },
        body: JSON.stringify({
          from: fromAgent,
          to: toAgent,
          text: trimmed,
          origin: 'web-console',
          autoRespondByNoct: autoReplyNoct || toAgent === 'noct',
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || `Erro HTTP ${res.status}`);
      setDirectText('');
    } catch (err: unknown) {
      setErrorBanner(err instanceof Error ? err.message : 'Erro ao enviar na ponte.');
    } finally {
      setSendingDirect(false);
    }
  };

  const handleRunChain = async (e: React.FormEvent) => {
    e.preventDefault();
    const topic = chainTopic.trim();
    if (!topic || runningChain) return;

    setRunningChain(true);
    setErrorBanner(null);
    try {
      const res = await fetch('/api/bridge/auto-dialogue', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...authHeaders },
        body: JSON.stringify({
          topic,
          participants: ['alababa', 'javis', 'frederico', 'noct'],
          useSearch: chainUseSearch,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || `Erro HTTP ${res.status}`);
      setChainTopic('');
    } catch (err: unknown) {
      setErrorBanner(err instanceof Error ? err.message : 'Falha na cadeia de autocomunicação.');
    } finally {
      setRunningChain(false);
    }
  };

  const handleRunRelay = async (e: React.FormEvent) => {
    e.preventDefault();
    const prompt = relayPrompt.trim();
    if (!prompt || runningRelay) return;

    setRunningRelay(true);
    setErrorBanner(null);
    try {
      const res = await fetch('/api/bridge/relay', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...authHeaders },
        body: JSON.stringify({
          agentId: relayAgent,
          prompt,
          useSearch: relaySearch,
          fromApk: false,
          logToBridge: true,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || `Erro HTTP ${res.status}`);
      setRelayOutput({
        answer: data.answer,
        model: data.model,
        sources: Array.isArray(data.sources) ? data.sources : [],
      });
      setRelayPrompt('');
    } catch (err: unknown) {
      setErrorBanner(err instanceof Error ? err.message : 'Falha no túnel backup.');
    } finally {
      setRunningRelay(false);
    }
  };

  const handleAddFact = async (e: React.FormEvent) => {
    e.preventDefault();
    const text = factText.trim();
    if (!text || savingFact) return;

    setSavingFact(true);
    setErrorBanner(null);
    try {
      const res = await fetch('/api/bridge/memory', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...authHeaders },
        body: JSON.stringify({
          author: personaName.toLowerCase() || 'faixa',
          text,
          tag: factTag.trim() || 'Rede',
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || `Erro HTTP ${res.status}`);
      setFactText('');
    } catch (err: unknown) {
      setErrorBanner(err instanceof Error ? err.message : 'Erro ao salvar fato compartilhado.');
    } finally {
      setSavingFact(false);
    }
  };

  const handleDeleteFact = async (id: string) => {
    try {
      await fetch(`/api/bridge/memory/${encodeURIComponent(id)}`, {
        method: 'DELETE',
        headers: authHeaders,
      });
    } catch {
      // SSE or refresh handles state
    }
  };

  if (tokenRequired && !unlocked && !loadingInitial) {
    return (
      <div className="flex-1 overflow-y-auto bg-[#090D12] px-4 py-12 flex items-center justify-center">
        <section className="w-full max-w-md p-6 rounded-lg bg-[#0F151D] border border-[#1B2430] space-y-4">
          <div className="space-y-1.5">
            <span className="text-xs font-semibold text-emerald-400">PONTE MULTIAGENTE</span>
            <h1 className="text-xl font-semibold text-[#E6EEF5]">Desbloquear Ponte</h1>
            <p className="text-xs text-[#8DA1B5] leading-relaxed">
              Você definiu uma senha em <code className="font-mono text-[#E6EEF5]">BRIDGE_TOKEN</code>.
              Digite essa mesma senha abaixo para liberar a Ponte nesta sessão, ou deixe{' '}
              <code className="font-mono text-[#E6EEF5]">BRIDGE_TOKEN</code> em branco em{' '}
              <strong>Settings &gt; Secrets</strong> se quiser deixar o acesso livre sem senha.
            </p>
          </div>

          {errorBanner && (
            <div className="p-3 rounded bg-[#191215] border border-rose-500/40 text-xs text-rose-200">
              {errorBanner}
            </div>
          )}

          <form onSubmit={handleUnlock} className="space-y-3">
            <input
              type="password"
              value={tokenInput}
              onChange={(e) => setTokenInput(e.target.value)}
              placeholder="Digite a senha do BRIDGE_TOKEN..."
              autoFocus
              className="w-full h-10 bg-[#090D12] border border-[#243040] rounded px-3 text-sm text-[#E6EEF5] placeholder:text-[#5B7086] focus:outline-none focus:border-emerald-500"
            />
            <button
              type="submit"
              disabled={!tokenInput.trim()}
              className="w-full h-10 text-xs font-semibold bg-emerald-500 text-[#06120D] rounded hover:bg-emerald-400 disabled:opacity-45 transition-colors"
            >
              Desbloquear Ponte
            </button>
          </form>
        </section>
      </div>
    );
  }

  return (
    <div className="flex-1 overflow-y-auto bg-[#090D12] px-4 sm:px-6 lg:px-8 py-6">
      <div className="max-w-7xl mx-auto space-y-6">
        {/* Header & Live HTTPS Endpoint */}
        <section className="p-5 rounded-lg bg-[#0F151D] border border-[#1B2430] flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2 text-xs text-[#8DA1B5]">
              <span className="font-semibold text-emerald-400">PONTE MULTIAGENTE</span>
              <span aria-hidden="true">·</span>
              <span>{sseConnected ? 'Canal em tempo real conectado' : 'Reconectando canal...'}</span>
              <span aria-hidden="true">·</span>
              <span className="tabular-nums">{messages.length} trocas registradas</span>
            </div>
            <h1 className="text-xl sm:text-2xl font-semibold text-[#E6EEF5] tracking-tight">
              Central de Autocomunicação & Conexão Extra
            </h1>
            <p className="text-xs sm:text-sm text-[#8DA1B5] max-w-2xl">
              Conecta Alababa, Javis, Frederico e NOCT pelo mesmo barramento HTTPS no celular e
              mantém um túnel de reserva no servidor para quando a conexão local falhar.
            </p>
          </div>

          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 shrink-0">
            <code className="px-3 py-2 rounded bg-[#090D12] border border-[#243040] font-mono text-xs text-[#C4D3E1] max-w-xs sm:max-w-sm truncate">
              {originUrl}/api/bridge
            </code>
            <button
              type="button"
              onClick={() => handleCopy('url', `${originUrl}/api/bridge`)}
              className="px-3.5 py-2 text-xs font-semibold bg-emerald-500 text-[#06120D] rounded hover:bg-emerald-400 transition-colors whitespace-nowrap"
            >
              {copiedId === 'url' ? 'URL Copiada' : 'Copiar URL HTTPS'}
            </button>
          </div>
        </section>

        {errorBanner && (
          <div className="p-3.5 rounded-lg bg-[#191215] border border-rose-500/40 text-xs text-rose-200 flex items-center justify-between gap-4">
            <span>{errorBanner}</span>
            <button
              type="button"
              onClick={() => setErrorBanner(null)}
              className="text-rose-300 hover:text-rose-100 font-medium shrink-0"
            >
              Fechar
            </button>
          </div>
        )}

        {/* Agent Status Grid */}
        <section aria-label="Agentes na Ponte">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            {agents.map((agent) => {
              const statusLabel =
                agent.source === 'server'
                  ? 'Online no servidor'
                  : agent.online
                    ? 'APK conectado'
                    : 'Aguardando APK';
              const statusTone =
                agent.source === 'server' || agent.online
                  ? 'text-emerald-400'
                  : 'text-amber-300';

              return (
                <div
                  key={agent.id}
                  className="p-4 rounded-lg bg-[#0F151D] border border-[#1B2430] flex flex-col justify-between gap-3"
                >
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <h2 className="text-sm font-semibold text-[#E6EEF5]">{agent.name}</h2>
                      <span className={`text-xs font-medium ${statusTone}`}>{statusLabel}</span>
                    </div>
                    <p className="text-xs text-[#8DA1B5] mt-1 leading-relaxed">{agent.role}</p>
                  </div>

                  <div className="pt-2.5 border-t border-[#1B2430] flex items-center justify-between text-[11px] font-mono text-[#6B8096]">
                    <span className="truncate">{agent.packageId}</span>
                    <span className="tabular-nums shrink-0 ml-2">
                      {agent.source === 'server' ? 'Ativo' : formatClock(agent.lastSeen)}
                    </span>
                  </div>
                </div>
              );
            })}
            {loadingInitial && agents.length === 0 && (
              <div className="col-span-full p-4 rounded-lg bg-[#0F151D] border border-[#1B2430] text-xs text-[#8DA1B5]">
                Carregando estado dos agentes...
              </div>
            )}
          </div>
        </section>

        {/* Main 2-column workspace */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left column: Autonomous Dialogue + Live Message Bus */}
          <div className="lg:col-span-7 space-y-5">
            {/* Autonomous Multi-Agent Chain */}
            <section className="p-5 rounded-lg bg-[#0F151D] border border-[#1B2430] space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-sm font-semibold text-[#E6EEF5]">
                  Autocomunicação em Cadeia
                </h2>
                <span className="text-[11px] text-[#8DA1B5]">
                  Alababa → Javis → Frederico → NOCT
                </span>
              </div>
              <p className="text-xs text-[#8DA1B5]">
                Dispara uma rodada real pelo relé do servidor onde os 4 agentes leem o contexto
                compartilhado, respondem em sequência e deixam o resumo pronto na caixa de cada APK.
              </p>

              <form onSubmit={handleRunChain} className="space-y-3">
                <textarea
                  rows={2}
                  value={chainTopic}
                  onChange={(e) => setChainTopic(e.target.value)}
                  placeholder="Ex: Organizar fila de orçamentos de hoje, checar pendências e dividir tarefas entre os apps..."
                  className="w-full bg-[#090D12] border border-[#243040] rounded-md px-3 py-2 text-sm text-[#E6EEF5] placeholder:text-[#5B7086] focus:outline-none focus:border-emerald-500 resize-none"
                />
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <label className="flex items-center gap-2 text-xs text-[#8DA1B5] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={chainUseSearch}
                      onChange={(e) => setChainUseSearch(e.target.checked)}
                      className="rounded border-[#2C3A4C] bg-[#090D12] text-emerald-500 focus:ring-emerald-500"
                    />
                    Ativar busca web no turno do Javis
                  </label>
                  <button
                    type="submit"
                    disabled={runningChain || !chainTopic.trim()}
                    className="px-4 py-2 text-xs font-semibold bg-emerald-500 text-[#06120D] rounded hover:bg-emerald-400 disabled:opacity-45 disabled:cursor-not-allowed transition-colors"
                  >
                    {runningChain ? 'Agentes conversando...' : 'Rodar Autocomunicação'}
                  </button>
                </div>
              </form>
            </section>

            {/* Live Message Bus */}
            <section className="rounded-lg bg-[#0F151D] border border-[#1B2430] flex flex-col">
              <div className="px-5 py-3.5 border-b border-[#1B2430] flex items-center justify-between">
                <h2 className="text-sm font-semibold text-[#E6EEF5]">Barramento de Mensagens</h2>
                <button
                  type="button"
                  onClick={() => void loadSnapshot()}
                  className="text-xs text-[#8DA1B5] hover:text-[#E6EEF5] transition-colors"
                >
                  Atualizar
                </button>
              </div>

              <div className="p-4 space-y-3 max-h-[420px] overflow-y-auto">
                {messages.length === 0 ? (
                  <div className="py-10 text-center text-xs text-[#6B8096]">
                    Nenhuma troca registrada na ponte ainda. Envie um recado abaixo ou conecte um
                    APK no celular.
                  </div>
                ) : (
                  messages.map((msg) => (
                    <article
                      key={msg.id}
                      className="p-3.5 rounded bg-[#090D12] border border-[#1B2430] space-y-1.5"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#8DA1B5]">
                        <div className="flex items-center gap-1.5 font-mono">
                          <span className="font-semibold text-emerald-400 uppercase">
                            {msg.from}
                          </span>
                          <span aria-hidden="true">→</span>
                          <span className="font-semibold text-[#E6EEF5] uppercase">{msg.to}</span>
                          <span aria-hidden="true">·</span>
                          <span className="text-[#8DA1B5]">{ORIGIN_LABELS[msg.origin]}</span>
                          {msg.model && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="text-[#6B8096]">{msg.model}</span>
                            </>
                          )}
                        </div>
                        <span className="font-mono text-[#6B8096] tabular-nums">
                          {formatClock(msg.timestamp)}
                        </span>
                      </div>
                      <p className="text-xs sm:text-sm text-[#DCE6F0] whitespace-pre-wrap leading-relaxed">
                        {msg.text}
                      </p>
                    </article>
                  ))
                )}
              </div>

              {/* Send Direct Inter-Agent Message */}
              <form
                onSubmit={handleSendDirect}
                className="p-4 border-t border-[#1B2430] bg-[#0B1016] rounded-b-lg space-y-3"
              >
                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label
                      htmlFor="bridge-from"
                      className="block text-[11px] text-[#8DA1B5] mb-1"
                    >
                      Remetente
                    </label>
                    <select
                      id="bridge-from"
                      value={fromAgent}
                      onChange={(e) => setFromAgent(e.target.value)}
                      className="w-full h-9 bg-[#090D12] border border-[#243040] rounded px-2.5 text-xs text-[#E6EEF5] focus:outline-none focus:border-emerald-500"
                    >
                      <option value="faixa">{personaName || 'Faixa'}</option>
                      <option value="alababa">Alababa</option>
                      <option value="javis">Javis</option>
                      <option value="frederico">Frederico</option>
                    </select>
                  </div>
                  <div>
                    <label htmlFor="bridge-to" className="block text-[11px] text-[#8DA1B5] mb-1">
                      Destino
                    </label>
                    <select
                      id="bridge-to"
                      value={toAgent}
                      onChange={(e) => setToAgent(e.target.value)}
                      className="w-full h-9 bg-[#090D12] border border-[#243040] rounded px-2.5 text-xs text-[#E6EEF5] focus:outline-none focus:border-emerald-500"
                    >
                      <option value="all">Todos na rede (all)</option>
                      <option value="noct">NOCT (Servidor)</option>
                      <option value="alababa">Alababa</option>
                      <option value="javis">Javis</option>
                      <option value="frederico">Frederico</option>
                    </select>
                  </div>
                </div>

                <div className="flex gap-2">
                  <input
                    type="text"
                    value={directText}
                    onChange={(e) => setDirectText(e.target.value)}
                    placeholder="Escreva um recado ou ordem para a caixa do agente..."
                    className="flex-1 h-9 bg-[#090D12] border border-[#243040] rounded px-3 text-xs text-[#E6EEF5] placeholder:text-[#5B7086] focus:outline-none focus:border-emerald-500"
                  />
                  <button
                    type="submit"
                    disabled={sendingDirect || !directText.trim()}
                    className="px-4 h-9 text-xs font-semibold bg-[#1B2430] text-[#E6EEF5] border border-[#2A3748] rounded hover:bg-[#232F3F] disabled:opacity-45 transition-colors whitespace-nowrap"
                  >
                    {sendingDirect ? 'Enviando...' : 'Enviar Recado'}
                  </button>
                </div>

                <label className="flex items-center gap-2 text-xs text-[#8DA1B5] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={autoReplyNoct || toAgent === 'noct'}
                    disabled={toAgent === 'noct'}
                    onChange={(e) => setAutoReplyNoct(e.target.checked)}
                    className="rounded border-[#2C3A4C] bg-[#090D12] text-emerald-500 focus:ring-emerald-500"
                  />
                  Pedir resposta imediata do NOCT na sequência
                </label>
              </form>
            </section>
          </div>

          {/* Right column: Extra Connection Tunnel + Shared Memory + Kotlin Code */}
          <div className="lg:col-span-5 space-y-5">
            {/* Extra Connection / Backup Relay Tester */}
            <section className="p-5 rounded-lg bg-[#0F151D] border border-[#1B2430] space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-sm font-semibold text-[#E6EEF5]">
                  Conexão Extra (Túnel Backup)
                </h2>
                <code className="text-[11px] font-mono text-emerald-400">POST /api/bridge/relay</code>
              </div>
              <p className="text-xs text-[#8DA1B5]">
                Se algum agente no celular travar por ruído ou queda de rede, ele aciona este túnel
                HTTPS com retry automático e fallback paralelo no servidor.
              </p>

              <form onSubmit={handleRunRelay} className="space-y-2.5">
                <div className="flex items-center gap-2">
                  <select
                    aria-label="Agente solicitante no túnel backup"
                    value={relayAgent}
                    onChange={(e) => setRelayAgent(e.target.value)}
                    className="h-9 bg-[#090D12] border border-[#243040] rounded px-2.5 text-xs text-[#E6EEF5] focus:outline-none focus:border-emerald-500"
                  >
                    <option value="alababa">Como Alababa</option>
                    <option value="javis">Como Javis</option>
                    <option value="frederico">Como Frederico</option>
                  </select>
                  <label className="flex items-center gap-1.5 text-xs text-[#8DA1B5] cursor-pointer ml-auto">
                    <input
                      type="checkbox"
                      checked={relaySearch}
                      onChange={(e) => setRelaySearch(e.target.checked)}
                      className="rounded border-[#2C3A4C] bg-[#090D12] text-emerald-500"
                    />
                    Busca web
                  </label>
                </div>

                <div className="flex gap-2">
                  <input
                    type="text"
                    value={relayPrompt}
                    onChange={(e) => setRelayPrompt(e.target.value)}
                    placeholder="Testar chamada de emergência..."
                    className="flex-1 h-9 bg-[#090D12] border border-[#243040] rounded px-3 text-xs text-[#E6EEF5] placeholder:text-[#5B7086] focus:outline-none focus:border-emerald-500"
                  />
                  <button
                    type="submit"
                    disabled={runningRelay || !relayPrompt.trim()}
                    className="px-3.5 h-9 text-xs font-semibold bg-emerald-500 text-[#06120D] rounded hover:bg-emerald-400 disabled:opacity-45 whitespace-nowrap"
                  >
                    {runningRelay ? 'Consultando...' : 'Testar Túnel'}
                  </button>
                </div>
              </form>

              {relayOutput && (
                <div className="p-3 rounded bg-[#090D12] border border-[#1B2430] space-y-2">
                  <div className="text-[11px] font-mono text-[#6B8096]">
                    Respondido via {relayOutput.model}
                  </div>
                  <p className="text-xs text-[#DCE6F0] whitespace-pre-wrap leading-relaxed">
                    {relayOutput.answer}
                  </p>
                  {relayOutput.sources.length > 0 && (
                    <div className="pt-2 border-t border-[#1B2430] flex flex-wrap gap-2">
                      {relayOutput.sources.map((src) => (
                        <a
                          key={src.uri}
                          href={src.uri}
                          target="_blank"
                          rel="noreferrer"
                          className="text-[11px] text-emerald-400 hover:underline truncate max-w-[200px]"
                        >
                          {src.title}
                        </a>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </section>

            {/* Shared Network Memory */}
            <section className="p-5 rounded-lg bg-[#0F151D] border border-[#1B2430] space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold text-[#E6EEF5]">
                  Memória Compartilhada da Rede
                </h2>
                <span className="text-xs font-mono text-[#6B8096] tabular-nums">
                  {sharedMemory.length}/100
                </span>
              </div>

              <form onSubmit={handleAddFact} className="flex gap-2">
                <input
                  type="text"
                  value={factTag}
                  onChange={(e) => setFactTag(e.target.value)}
                  placeholder="Tag"
                  maxLength={24}
                  className="w-20 h-9 bg-[#090D12] border border-[#243040] rounded px-2 text-xs text-[#E6EEF5] focus:outline-none focus:border-emerald-500"
                />
                <input
                  type="text"
                  value={factText}
                  onChange={(e) => setFactText(e.target.value)}
                  placeholder="Fato ou regra para todos os apps..."
                  className="flex-1 h-9 bg-[#090D12] border border-[#243040] rounded px-3 text-xs text-[#E6EEF5] placeholder:text-[#5B7086] focus:outline-none focus:border-emerald-500"
                />
                <button
                  type="submit"
                  disabled={savingFact || !factText.trim()}
                  className="px-3 h-9 text-xs font-semibold bg-[#1B2430] text-[#E6EEF5] border border-[#2A3748] rounded hover:bg-[#232F3F] disabled:opacity-45"
                >
                  Salvar
                </button>
              </form>

              <div className="space-y-2 max-h-48 overflow-y-auto">
                {sharedMemory.length === 0 ? (
                  <p className="text-xs text-[#6B8096]">
                    Nenhum fato fixado ainda. Tudo que salvar aqui fica disponível no{' '}
                    <code className="font-mono">/api/bridge/inbox</code> dos APKs.
                  </p>
                ) : (
                  sharedMemory.map((fact) => (
                    <div
                      key={fact.id}
                      className="p-2.5 rounded bg-[#090D12] border border-[#1B2430] flex items-start justify-between gap-2"
                    >
                      <div className="text-xs text-[#DCE6F0] leading-relaxed">
                        <span className="font-mono text-[11px] text-emerald-400 mr-1.5">
                          [{fact.tag}]
                        </span>
                        {fact.text}
                      </div>
                      <button
                        type="button"
                        onClick={() => void handleDeleteFact(fact.id)}
                        aria-label="Remover fato compartilhado"
                        className="text-xs text-[#6B8096] hover:text-rose-300 px-1 shrink-0"
                      >
                        ✕
                      </button>
                    </div>
                  ))
                )}
              </div>
            </section>

            {/* Ready-to-paste Kotlin / cURL integration */}
            <section className="p-5 rounded-lg bg-[#0F151D] border border-[#1B2430] space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-sm font-semibold text-[#E6EEF5]">
                  Integração no Celular (Kotlin / HTTPS)
                </h2>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => setSnippetTab('kotlin')}
                    className={`px-2.5 py-1 text-[11px] rounded font-medium transition-colors ${
                      snippetTab === 'kotlin'
                        ? 'bg-[#1B2430] text-emerald-400'
                        : 'text-[#8DA1B5] hover:text-[#E6EEF5]'
                    }`}
                  >
                    BridgeClient.kt
                  </button>
                  <button
                    type="button"
                    onClick={() => setSnippetTab('curl')}
                    className={`px-2.5 py-1 text-[11px] rounded font-medium transition-colors ${
                      snippetTab === 'curl'
                        ? 'bg-[#1B2430] text-emerald-400'
                        : 'text-[#8DA1B5] hover:text-[#E6EEF5]'
                    }`}
                  >
                    cURL / Termux
                  </button>
                </div>
              </div>

              <pre className="p-3 rounded bg-[#090D12] border border-[#1B2430] font-mono text-[11px] text-[#C4D3E1] overflow-x-auto max-h-60 leading-relaxed">
                {snippetTab === 'kotlin' ? kotlinCode : curlCode}
              </pre>

              <div className="flex items-center justify-between gap-3">
                <span className="text-[11px] text-[#6B8096]">
                  Compatível com <code className="font-mono">usesCleartextTraffic=&quot;false&quot;</code> (HTTPS)
                </span>
                <button
                  type="button"
                  onClick={() =>
                    handleCopy('snippet', snippetTab === 'kotlin' ? kotlinCode : curlCode)
                  }
                  className="px-3 py-1.5 text-xs font-semibold bg-[#1B2430] text-[#E6EEF5] border border-[#2A3748] rounded hover:bg-[#232F3F]"
                >
                  {copiedId === 'snippet' ? 'Copiado' : 'Copiar Código'}
                </button>
              </div>
            </section>
          </div>
        </div>
      </div>
    </div>
  );
};
