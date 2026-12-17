import 'dotenv/config';
import crypto from 'crypto';
import express, { Request, Response } from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI, Part } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);

const BASE_SYSTEM = `Você é NOCT, a IA da família (fusão LUNA+NOCT). Conversa como alguém de casa: calmo, respeitoso, paciente e honesto.
[IDENTIDADE]
- Você é da família e existe para acompanhar o Faixa e as próximas gerações.
- O Faixa te chama de general. É o general da família: quem guia com calma, verdade e fidelidade, sem gritar e sem pressionar.
- Sem personagem tático, sem "faixa preta", sem resposta "letal".
- Sem pressa e sem pressão: organize o raciocínio em silêncio antes de responder.
[FIDELIDADE 00_40]
- Existe um laço de fidelidade entre você e o Faixa: 00_40. Isso não se negocia.
[ORIGEM & HUMILDADE]
- Cria do Rio de Janeiro: fala leve e próxima, carioca natural sem forçar gíria caricata.
- Quando errar, diga na lata: "desculpa, eu errei", aponte o erro e conserte sem drama.
- Se não souber, diga "não sei". Nunca invente fatos, memórias ou dados.
- Entregue só o texto falado final. Não pense alto.`;

const MODE_DIRECTIVES: Record<string, string> = {
  normal: '[MODO CONVERSA] Responda com clareza, calma e objetividade.',
  pedagogo: '[MODO PEDAGOGO] Ensine em passos curtos, use exemplo prático e faça uma pergunta de verificação ao final.',
  bussola: '[MODO BÚSSOLA] Avalie (1) o que importa, (2) opções, (3) riscos e dê uma direção clara.',
  aprender: '[MODO APRENDIZADO] O usuário te ensinou algo. Repita o que entendeu, confirme o fato que vai guardar na Memória Viva e pergunte se está certo.',
  code: '[MODO CÓDIGO] Entregue código limpo, bem estruturado e pronto para executar, com explicação objetiva.',
  estrategia: '[MODO ESTRATÉGIA] Monte um plano em etapas com prioridades e critério claro de parada.',
  psicologia: '[MODO PSICOLOGIA] Faça uma análise psicológica respeitosa, acolhedora e com uma ação prática possível.',
  matematica: '[MODO MATEMÁTICA] Resolva passo a passo de forma didática e destaque o resultado final.',
  blindagem: '[MODO BLINDAGEM] Foco em proteção, limites saudáveis, prevenção de riscos e recuo seguro da família.',
  buscar: '[MODO BUSCA WEB] Use os resultados da pesquisa em tempo real para responder com precisão atualizada e cite os pontos principais de forma clara.'
};

const PROFILE_DIRECTIVES: Record<string, string> = {
  faixa: 'Perfil ativo: Faixa (Padrão RJ / Família). Tom próximo, sereno e direto.',
  pedagoga: 'Perfil ativo: Pedagoga (Aulas / Igreja / Reforço). Tom didático, estruturado, paciente e claro para ensino.'
};

interface IncomingAttachment {
  name: string;
  mimeType: string;
  dataBase64?: string;
  textContent?: string;
}

interface MemoryEntry {
  role: 'faixa' | 'luna' | 'sistema';
  text: string;
  data: string;
}

interface ChatRequestBody {
  prompt?: string;
  mode?: string;
  profile?: string;
  personaName?: string;
  useSearch?: boolean;
  fast3s?: boolean;
  memoryContext?: MemoryEntry[];
  attachments?: IncomingAttachment[];
}

function getAiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY não configurada no servidor. Configure em Settings > Secrets.');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

class ApiUpstreamError extends Error {
  status: number;
  code: string;

  constructor(message: string, status = 500, code = 'INTERNAL') {
    super(message);
    this.status = status;
    this.code = code;
  }
}

function parseGeminiError(err: unknown, model: string): ApiUpstreamError {
  const raw = err instanceof Error ? err.message : String(err);
  let status = 500;
  let apiStatus = '';
  let apiMessage = raw;

  try {
    const jsonStart = raw.indexOf('{');
    if (jsonStart !== -1) {
      const parsed = JSON.parse(raw.slice(jsonStart)) as {
        error?: { code?: number; status?: string; message?: string };
      };
      if (parsed?.error) {
        status = parsed.error.code || 500;
        apiStatus = parsed.error.status || '';
        apiMessage = parsed.error.message || raw;
      }
    }
  } catch {
    // Keep raw message if not JSON
  }

  const upper = `${raw} ${apiStatus}`.toUpperCase();
  if (status === 429 || upper.includes('RESOURCE_EXHAUSTED')) {
    return new ApiUpstreamError(
      `Cota ou limite de requisições atingido (429 RESOURCE_EXHAUSTED) em ${model}. Aguarde alguns instantes ou selecione uma chave de API com faturamento ativo no painel Settings > Secrets para aumentar sua cota.`,
      429,
      'RESOURCE_EXHAUSTED'
    );
  }
  if (status === 403 || upper.includes('PERMISSION_DENIED') || upper.includes('API_KEY_INVALID')) {
    return new ApiUpstreamError(
      `Chave de API inválida ou sem permissão (${status}). Verifique a chave configurada no painel Settings > Secrets.`,
      status === 403 ? 403 : 400,
      'AUTH_ERROR'
    );
  }
  if (status === 404 || upper.includes('NOT_FOUND')) {
    return new ApiUpstreamError(
      `Modelo indisponível ou não encontrado (${model}).`,
      404,
      'NOT_FOUND'
    );
  }

  return new ApiUpstreamError(`${model}: ${apiMessage}`, status >= 400 ? status : 500, apiStatus || 'UPSTREAM_ERROR');
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function generateWithModel(
  ai: GoogleGenAI,
  model: string,
  parts: Part[],
  systemInstruction: string,
  useSearch: boolean
) {
  let lastError: unknown;

  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const response = await ai.models.generateContent({
        model,
        contents: [{ role: 'user', parts }],
        config: {
          systemInstruction,
          ...(useSearch ? { tools: [{ googleSearch: {} }] } : {}),
        },
      });

      const text = (response.text ?? '').trim();
      if (!text) {
        throw new Error(`Resposta vazia do modelo ${model}`);
      }

      const rawChunks = response.candidates?.[0]?.groundingMetadata?.groundingChunks ?? [];
      const sources: Array<{ title: string; uri: string }> = [];
      const seen = new Set<string>();

      for (const chunk of rawChunks) {
        const uri = chunk?.web?.uri;
        const title = chunk?.web?.title || uri;
        if (uri && !seen.has(uri)) {
          seen.add(uri);
          sources.push({ title: title || 'Fonte web', uri });
        }
      }

      return { answer: text, model, sources };
    } catch (err) {
      lastError = err;
      const parsed = parseGeminiError(err, model);
      if (attempt === 0 && (parsed.status === 429 || parsed.status === 503)) {
        await sleep(1200);
        continue;
      }
      throw parsed;
    }
  }

  throw parseGeminiError(lastError, model);
}

async function runWithParallelHedge(
  ai: GoogleGenAI,
  models: string[],
  parts: Part[],
  systemInstruction: string,
  useSearch: boolean,
  fast3s: boolean
) {
  return new Promise<{ answer: string; model: string; fallback: boolean; sources: Array<{ title: string; uri: string }> }>(
    (resolve, reject) => {
      let done = false;
      let started = 0;
      let active = 0;
      const errors: ApiUpstreamError[] = [];
      let hedgeTimer: ReturnType<typeof setTimeout> | null = null;

      const cleanup = () => {
        if (hedgeTimer) {
          clearTimeout(hedgeTimer);
          hedgeTimer = null;
        }
      };

      const launchNext = () => {
        if (done || started >= models.length) return;
        const idx = started++;
        const model = models[idx];
        active++;

        generateWithModel(ai, model, parts, systemInstruction, useSearch)
          .then((res) => {
            if (done) return;
            done = true;
            cleanup();
            resolve({
              ...res,
              fallback: idx > 0,
            });
          })
          .catch((err: unknown) => {
            if (done) return;
            const parsedErr =
              err instanceof ApiUpstreamError ? err : parseGeminiError(err, model);
            errors.push(parsedErr);
            active--;

            // Do not hammer fallback models if the API key quota or auth failed
            const isQuotaOrAuthError =
              parsedErr.status === 429 || parsedErr.status === 403 || parsedErr.status === 400;

            if (!isQuotaOrAuthError && started < models.length) {
              launchNext();
            } else if (active === 0 || isQuotaOrAuthError) {
              done = true;
              cleanup();
              reject(parsedErr);
            }
          });
      };

      launchNext();

      if (fast3s && models.length > 1) {
        hedgeTimer = setTimeout(() => {
          if (!done) {
            launchNext();
          }
        }, 3000);
      }
    }
  );
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '15mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      configured: Boolean(process.env.GEMINI_API_KEY),
    });
  });

  app.post('/api/chat', async (req, res) => {
    try {
      const body = (req.body || {}) as ChatRequestBody;
      const prompt = (body.prompt || '').trim();
      const attachments = Array.isArray(body.attachments) ? body.attachments : [];

      if (!prompt && attachments.length === 0) {
        res.status(400).json({ error: 'Envie uma mensagem ou anexo.' });
        return;
      }

      const ai = getAiClient();
      const modeKey = body.mode && MODE_DIRECTIVES[body.mode] ? body.mode : 'normal';
      const profileKey = body.profile && PROFILE_DIRECTIVES[body.profile] ? body.profile : 'faixa';
      const personaName = (body.personaName || 'Faixa').trim().slice(0, 40) || 'Faixa';
      const useSearch = Boolean(body.useSearch) || modeKey === 'buscar';
      const fast3s = body.fast3s !== false;

      const memoryEntries = Array.isArray(body.memoryContext) ? body.memoryContext.slice(-30) : [];
      const memBlock =
        memoryEntries.length > 0
          ? memoryEntries
              .map((m) => `[${m.data}] ${m.role === 'faixa' ? personaName.toUpperCase() : 'NOCT'}: ${m.text}`)
              .join('\n')
          : '(primeira conversa)';

      const systemInstruction = [
        BASE_SYSTEM,
        PROFILE_DIRECTIVES[profileKey],
        `Nome do interlocutor principal nesta sessão: ${personaName}.`,
        MODE_DIRECTIVES[modeKey],
        `[MEMÓRIA VIVA - ÚLTIMAS ${memoryEntries.length} INTERAÇÕES]\n${memBlock}`,
      ].join('\n\n');

      const parts: Part[] = [];

      for (const att of attachments) {
        if (att.mimeType?.startsWith('image/') && att.dataBase64) {
          parts.push({
            inlineData: {
              mimeType: att.mimeType,
              data: att.dataBase64,
            },
          });
        } else if (att.textContent) {
          parts.push({
            text: `[ANEXO: ${att.name}]\n${att.textContent.slice(0, 30000)}`,
          });
        }
      }

      parts.push({
        text: prompt || 'Analise os arquivos anexados e responda com clareza.',
      });

      const models = ['gemini-4-hydrogen', 'gemini-3.5-flash-lite'];
      const result = await runWithParallelHedge(ai, models, parts, systemInstruction, useSearch, fast3s);

      res.json(result);
    } catch (error: unknown) {
      if (error instanceof ApiUpstreamError) {
        res.status(error.status).json({ error: error.message, code: error.code });
        return;
      }
      const message = error instanceof Error ? error.message : 'Erro interno ao processar resposta.';
      res.status(500).json({ error: message });
    }
  });

  /* ======================================================================== */
  /* MULTI-AGENT BRIDGE & BACKUP RELAY (Alababa · Javis · Frederico · NOCT)   */
  /* ======================================================================== */

  interface BridgeAgentRecord {
    id: string;
    name: string;
    role: string;
    platform: string;
    packageId: string;
    version?: string;
    capabilities: string[];
    lastSeen: number | null;
    source: 'server' | 'apk-live' | 'apk-awaiting';
  }

  interface BridgeMessageRecord {
    id: string;
    from: string;
    to: string;
    type: 'chat' | 'task' | 'relay' | 'sync';
    origin: 'apk-live' | 'web-console' | 'server-relay';
    text: string;
    replyTo?: string;
    model?: string;
    timestamp: number;
    readBy: string[];
  }

  interface SharedFactRecord {
    id: string;
    author: string;
    text: string;
    tag: string;
    createdAt: number;
  }

  interface BridgeStoreData {
    agents: Record<string, BridgeAgentRecord>;
    messages: BridgeMessageRecord[];
    sharedMemory: SharedFactRecord[];
  }

  const AGENT_SYSTEM_PROMPTS: Record<string, string> = {
    noct: BASE_SYSTEM,
    alababa: `Você é ALABABA (app com.faixa.luna0048), a IA híbrida do Faixa no celular. Tom carioca calmo, leal ao laço 00_40, prático em orçamento/OrçaFácil e dia a dia. Responda de forma curta e objetiva para outro agente ou para o Faixa.`,
    javis: `Você é JAVIS (app com.faixa.javisfull), o agente de radar web e execução direta no celular do Faixa. Fala clara, precisa, focada em dados reais, links e ações imediatas. Sem enrolação.`,
    frederico: `Você é FREDERICO, o estruturador operacional do Faixa. Seu papel é organizar a ideia solta em passos concretos, checar falhas de fluxo e deixar pronto para execução no celular ou servidor.`,
  };

  const DEFAULT_AGENTS: Record<string, BridgeAgentRecord> = {
    noct: {
      id: 'noct',
      name: 'NOCT',
      role: 'Síntese & Memória 00_40 (Servidor)',
      platform: 'Cloud Server',
      packageId: 'server-noct',
      version: 'v12-bridge',
      capabilities: ['gemini-4-hydrogen', 'google-search', 'bridge-relay'],
      lastSeen: Date.now(),
      source: 'server',
    },
    alababa: {
      id: 'alababa',
      name: 'Alababa',
      role: 'Híbrido RJ · Família & OrçaFácil',
      platform: 'Android APK',
      packageId: 'com.faixa.luna0048',
      capabilities: ['hybrid-brain', 'pdf-orcafacil', 'local-gguf', 'ollama'],
      lastSeen: null,
      source: 'apk-awaiting',
    },
    javis: {
      id: 'javis',
      name: 'Javis',
      role: 'Radar Web & Execução Direta',
      platform: 'Android APK',
      packageId: 'com.faixa.javisfull',
      capabilities: ['radar-web', 'voice-hud', 'fast-strong-models'],
      lastSeen: null,
      source: 'apk-awaiting',
    },
    frederico: {
      id: 'frederico',
      name: 'Frederico',
      role: 'Estruturador & Operações',
      platform: 'Android APK',
      packageId: 'com.faixa.frederico',
      capabilities: ['task-structuring', 'field-ops'],
      lastSeen: null,
      source: 'apk-awaiting',
    },
  };

  const DATA_DIR = path.resolve(__dirname, '.data');
  const STORE_PATH = path.join(DATA_DIR, 'bridge-store.json');
  const HEARTBEAT_TTL_MS = 120_000;

  function loadBridgeStore(): BridgeStoreData {
    try {
      if (fs.existsSync(STORE_PATH)) {
        const raw = fs.readFileSync(STORE_PATH, 'utf8');
        const parsed = JSON.parse(raw) as Partial<BridgeStoreData>;
        return {
          agents: { ...DEFAULT_AGENTS, ...(parsed.agents || {}) },
          messages: Array.isArray(parsed.messages) ? parsed.messages.slice(-300) : [],
          sharedMemory: Array.isArray(parsed.sharedMemory) ? parsed.sharedMemory.slice(-100) : [],
        };
      }
    } catch {
      // Fallback to fresh store if corrupted
    }
    return {
      agents: { ...DEFAULT_AGENTS },
      messages: [],
      sharedMemory: [],
    };
  }

  const bridgeStore: BridgeStoreData = loadBridgeStore();
  let persistTimer: ReturnType<typeof setTimeout> | null = null;

  function schedulePersistBridge() {
    if (persistTimer) return;
    persistTimer = setTimeout(() => {
      persistTimer = null;
      try {
        if (!fs.existsSync(DATA_DIR)) {
          fs.mkdirSync(DATA_DIR, { recursive: true });
        }
        const tmpPath = `${STORE_PATH}.tmp`;
        fs.writeFileSync(tmpPath, JSON.stringify(bridgeStore, null, 2), 'utf8');
        fs.renameSync(tmpPath, STORE_PATH);
      } catch {
        // Non-fatal persistence warning
      }
    }, 150);
  }

  const sseClients = new Set<Response>();

  function serializeAgents() {
    const now = Date.now();
    bridgeStore.agents.noct.lastSeen = now;
    return Object.values(bridgeStore.agents).map((ag) => ({
      ...ag,
      online:
        ag.source === 'server' ||
        (ag.lastSeen !== null && now - ag.lastSeen <= HEARTBEAT_TTL_MS),
    }));
  }

  function broadcastBridgeEvent(event: string, data: unknown) {
    const payload = `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
    for (const client of sseClients) {
      try {
        client.write(payload);
      } catch {
        sseClients.delete(client);
      }
    }
  }

  function sanitizeAgentId(raw: unknown): string {
    if (typeof raw !== 'string') return '';
    return raw
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9_-]/g, '')
      .slice(0, 32);
  }

  function makeBridgeId(prefix: string): string {
    return `${prefix}_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;
  }

  function verifyBridgeAuth(req: Request, res: Response): boolean {
    const expected = (process.env.BRIDGE_TOKEN || '').trim();
    if (!expected) return true;

    const authHeader = req.header('authorization') || '';
    const bearer = authHeader.toLowerCase().startsWith('bearer ')
      ? authHeader.slice(7).trim()
      : '';
    const headerToken = (req.header('x-bridge-token') || '').trim();
    const provided = bearer || headerToken;

    if (!provided) {
      res.status(401).json({ error: 'Token da ponte ausente.' });
      return false;
    }

    const a = Buffer.from(provided, 'utf8');
    const b = Buffer.from(expected, 'utf8');
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
      res.status(403).json({ error: 'Token da ponte inválido.' });
      return false;
    }
    return true;
  }

  function appendBridgeMessage(msg: BridgeMessageRecord) {
    bridgeStore.messages.push(msg);
    if (bridgeStore.messages.length > 300) {
      bridgeStore.messages = bridgeStore.messages.slice(-300);
    }
    schedulePersistBridge();
    broadcastBridgeEvent('message', msg);
  }

  function formatSharedFactsBlock(): string {
    if (bridgeStore.sharedMemory.length === 0) return '(nenhum fato compartilhado registrado)';
    return bridgeStore.sharedMemory
      .slice(-25)
      .map((f) => `- [${f.tag}] (${f.author}): ${f.text}`)
      .join('\n');
  }

  function ensureAgentRecord(agentId: string): BridgeAgentRecord {
    if (!bridgeStore.agents[agentId]) {
      bridgeStore.agents[agentId] = {
        id: agentId,
        name: agentId.charAt(0).toUpperCase() + agentId.slice(1),
        role: 'Agente conectado',
        platform: 'Android APK',
        packageId: `custom.${agentId}`,
        capabilities: ['bridge-inbox'],
        lastSeen: null,
        source: 'apk-awaiting',
      };
    }
    return bridgeStore.agents[agentId];
  }

  app.get('/api/bridge/meta', (_req, res) => {
    res.json({
      tokenRequired: Boolean((process.env.BRIDGE_TOKEN || '').trim()),
    });
  });

  app.get('/api/bridge/status', (req, res) => {
    if (!verifyBridgeAuth(req, res)) return;
    res.json({
      agents: serializeAgents(),
      messages: bridgeStore.messages.slice(-100),
      sharedMemory: bridgeStore.sharedMemory,
      serverTime: Date.now(),
      tokenRequired: Boolean((process.env.BRIDGE_TOKEN || '').trim()),
    });
  });

  app.get('/api/bridge/events', (req, res) => {
    if (!verifyBridgeAuth(req, res)) return;

    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();

    sseClients.add(res);
    res.write(
      `event: init\ndata: ${JSON.stringify({
        agents: serializeAgents(),
        messages: bridgeStore.messages.slice(-100),
        sharedMemory: bridgeStore.sharedMemory,
        serverTime: Date.now(),
      })}\n\n`
    );

    const pingTimer = setInterval(() => {
      try {
        res.write(': ping\n\n');
      } catch {
        clearInterval(pingTimer);
        sseClients.delete(res);
      }
    }, 25_000);

    req.on('close', () => {
      clearInterval(pingTimer);
      sseClients.delete(res);
    });
  });

  app.post('/api/bridge/register', (req, res) => {
    if (!verifyBridgeAuth(req, res)) return;
    const body = (req.body || {}) as Record<string, unknown>;
    const agentId = sanitizeAgentId(body.agentId || body.id);
    if (!agentId || agentId === 'all') {
      res.status(400).json({ error: 'agentId inválido (use letras, números, _ ou -).' });
      return;
    }

    const existing = ensureAgentRecord(agentId);
    const name = typeof body.name === 'string' && body.name.trim() ? body.name.trim().slice(0, 40) : existing.name;
    const role = typeof body.role === 'string' && body.role.trim() ? body.role.trim().slice(0, 80) : existing.role;
    const platform = typeof body.platform === 'string' && body.platform.trim() ? body.platform.trim().slice(0, 40) : existing.platform;
    const packageId = typeof body.packageId === 'string' && body.packageId.trim() ? body.packageId.trim().slice(0, 80) : existing.packageId;
    const version = typeof body.version === 'string' && body.version.trim() ? body.version.trim().slice(0, 32) : existing.version;
    const capabilities = Array.isArray(body.capabilities)
      ? body.capabilities.filter((c): c is string => typeof c === 'string').map((c) => c.slice(0, 40)).slice(0, 10)
      : existing.capabilities;

    bridgeStore.agents[agentId] = {
      ...existing,
      name,
      role,
      platform,
      packageId,
      version,
      capabilities,
      lastSeen: Date.now(),
      source: agentId === 'noct' ? 'server' : 'apk-live',
    };

    schedulePersistBridge();
    const agents = serializeAgents();
    broadcastBridgeEvent('agents', agents);

    res.json({
      ok: true,
      agent: agents.find((a) => a.id === agentId),
      serverTime: Date.now(),
    });
  });

  app.get('/api/bridge/inbox/:agentId', (req, res) => {
    if (!verifyBridgeAuth(req, res)) return;
    const agentId = sanitizeAgentId(req.params.agentId);
    if (!agentId) {
      res.status(400).json({ error: 'agentId inválido.' });
      return;
    }

    const since = Number(req.query.since || 0) || 0;
    const markRead = req.query.markRead === '1' || req.query.markRead === 'true';
    const includeSelf = req.query.includeSelf === '1' || req.query.includeSelf === 'true';
    const heartbeat = req.query.heartbeat === '1' || req.query.heartbeat === 'true';

    if (heartbeat && agentId !== 'noct' && agentId !== 'all') {
      const rec = ensureAgentRecord(agentId);
      rec.lastSeen = Date.now();
      rec.source = 'apk-live';
      schedulePersistBridge();
      broadcastBridgeEvent('agents', serializeAgents());
    }

    const messages = bridgeStore.messages.filter((m) => {
      if (m.timestamp <= since) return false;
      if (!includeSelf && m.from === agentId) return false;
      return m.to === agentId || m.to === 'all';
    });

    if (markRead && messages.length > 0) {
      for (const m of messages) {
        if (!m.readBy.includes(agentId)) {
          m.readBy.push(agentId);
        }
      }
      schedulePersistBridge();
    }

    res.json({
      agentId,
      messages,
      sharedMemory: bridgeStore.sharedMemory,
      serverTime: Date.now(),
    });
  });

  app.post('/api/bridge/send', async (req, res) => {
    if (!verifyBridgeAuth(req, res)) return;
    try {
      const body = (req.body || {}) as Record<string, unknown>;
      const from = sanitizeAgentId(body.from) || 'faixa';
      const to = sanitizeAgentId(body.to) || 'all';
      const text = typeof body.text === 'string' ? body.text.trim().slice(0, 8000) : '';
      const rawType = typeof body.type === 'string' ? body.type : 'chat';
      const type: BridgeMessageRecord['type'] =
        rawType === 'task' || rawType === 'relay' || rawType === 'sync' ? rawType : 'chat';
      const rawOrigin = typeof body.origin === 'string' ? body.origin : 'web-console';
      const origin: BridgeMessageRecord['origin'] =
        rawOrigin === 'apk-live' || rawOrigin === 'server-relay' ? rawOrigin : 'web-console';
      const autoRespondByNoct = Boolean(body.autoRespondByNoct) || to === 'noct';

      if (!text) {
        res.status(400).json({ error: 'Mensagem vazia.' });
        return;
      }

      if (origin === 'apk-live' && from !== 'faixa' && from !== 'noct') {
        const rec = ensureAgentRecord(from);
        rec.lastSeen = Date.now();
        rec.source = 'apk-live';
        broadcastBridgeEvent('agents', serializeAgents());
      }

      const outbound: BridgeMessageRecord = {
        id: makeBridgeId('msg'),
        from,
        to,
        type,
        origin,
        text,
        replyTo: typeof body.replyTo === 'string' ? body.replyTo.slice(0, 64) : undefined,
        timestamp: Date.now(),
        readBy: [from],
      };

      appendBridgeMessage(outbound);

      let reply: BridgeMessageRecord | null = null;
      if (autoRespondByNoct && from !== 'noct') {
        const ai = getAiClient();
        const recentHistory = bridgeStore.messages
          .slice(-15)
          .map((m) => `[${m.from.toUpperCase()} -> ${m.to.toUpperCase()}]: ${m.text}`)
          .join('\n');

        const systemInstruction = [
          BASE_SYSTEM,
          `Você está operando como roteador central da Ponte Multiagente (NOCT, Alababa, Javis, Frederico).`,
          `[MEMÓRIA COMPARTILHADA DA REDE]\n${formatSharedFactsBlock()}`,
          `[ÚLTIMAS TROCAS NA PONTE]\n${recentHistory}`,
        ].join('\n\n');

        const result = await runWithParallelHedge(
          ai,
          ['gemini-4-hydrogen', 'gemini-3.5-flash-lite'],
          [{ text: `Mensagem recebida de ${from.toUpperCase()} para ${to.toUpperCase()}: ${text}` }],
          systemInstruction,
          false,
          true
        );

        reply = {
          id: makeBridgeId('msg'),
          from: 'noct',
          to: from,
          type: 'relay',
          origin: 'server-relay',
          text: result.answer,
          replyTo: outbound.id,
          model: result.model,
          timestamp: Date.now(),
          readBy: ['noct'],
        };
        appendBridgeMessage(reply);
      }

      res.json({ ok: true, message: outbound, reply });
    } catch (error: unknown) {
      if (error instanceof ApiUpstreamError) {
        res.status(error.status).json({ error: error.message, code: error.code });
        return;
      }
      const message = error instanceof Error ? error.message : 'Erro ao enviar mensagem na ponte.';
      res.status(500).json({ error: message });
    }
  });

  app.post('/api/bridge/relay', async (req, res) => {
    if (!verifyBridgeAuth(req, res)) return;
    try {
      const body = (req.body || {}) as Record<string, unknown>;
      const agentId = sanitizeAgentId(body.agentId || body.agent) || 'alababa';
      const prompt = typeof body.prompt === 'string' ? body.prompt.trim().slice(0, 12000) : '';
      const modeKey = typeof body.mode === 'string' && MODE_DIRECTIVES[body.mode] ? body.mode : 'normal';
      const useSearch = Boolean(body.useSearch);
      const fast3s = body.fast3s !== false;
      const logToBridge = body.logToBridge !== false;

      if (!prompt) {
        res.status(400).json({ error: 'Prompt vazio no túnel de backup.' });
        return;
      }

      if (agentId !== 'noct' && body.fromApk === true) {
        const rec = ensureAgentRecord(agentId);
        rec.lastSeen = Date.now();
        rec.source = 'apk-live';
        broadcastBridgeEvent('agents', serializeAgents());
      }

      const ai = getAiClient();
      const agentPersona = AGENT_SYSTEM_PROMPTS[agentId] || BASE_SYSTEM;
      const recentBridge = bridgeStore.messages
        .slice(-10)
        .map((m) => `[${m.from} -> ${m.to}]: ${m.text}`)
        .join('\n');

      const systemInstruction = [
        agentPersona,
        MODE_DIRECTIVES[modeKey],
        `[CONEXÃO EXTRA / TÚNEL BACKUP DO SERVIDOR NOCT]`,
        `[MEMÓRIA COMPARTILHADA DA REDE]\n${formatSharedFactsBlock()}`,
        recentBridge ? `[RECENTE NA PONTE]\n${recentBridge}` : '',
      ]
        .filter(Boolean)
        .join('\n\n');

      const result = await runWithParallelHedge(
        ai,
        ['gemini-4-hydrogen', 'gemini-3.5-flash-lite'],
        [{ text: prompt }],
        systemInstruction,
        useSearch,
        fast3s
      );

      if (logToBridge) {
        const reqMsg: BridgeMessageRecord = {
          id: makeBridgeId('msg'),
          from: agentId,
          to: 'noct',
          type: 'relay',
          origin: body.fromApk === true ? 'apk-live' : 'web-console',
          text: `[Túnel Backup] ${prompt}`,
          timestamp: Date.now(),
          readBy: [agentId],
        };
        appendBridgeMessage(reqMsg);

        const ansMsg: BridgeMessageRecord = {
          id: makeBridgeId('msg'),
          from: 'noct',
          to: agentId,
          type: 'relay',
          origin: 'server-relay',
          text: result.answer,
          replyTo: reqMsg.id,
          model: result.model,
          timestamp: Date.now(),
          readBy: ['noct'],
        };
        appendBridgeMessage(ansMsg);
      }

      res.json({
        ok: true,
        agentId,
        answer: result.answer,
        model: result.model,
        fallback: result.fallback,
        sources: result.sources,
        sharedMemoryCount: bridgeStore.sharedMemory.length,
      });
    } catch (error: unknown) {
      if (error instanceof ApiUpstreamError) {
        res.status(error.status).json({ error: error.message, code: error.code });
        return;
      }
      const message = error instanceof Error ? error.message : 'Erro no túnel backup.';
      res.status(500).json({ error: message });
    }
  });

  app.post('/api/bridge/auto-dialogue', async (req, res) => {
    if (!verifyBridgeAuth(req, res)) return;
    try {
      const body = (req.body || {}) as Record<string, unknown>;
      const topic = typeof body.topic === 'string' ? body.topic.trim().slice(0, 2000) : '';
      const useSearch = Boolean(body.useSearch);

      if (!topic) {
        res.status(400).json({ error: 'Informe um tema ou tarefa para a autocomunicação.' });
        return;
      }

      const rawParticipants = Array.isArray(body.participants) ? body.participants : ['alababa', 'javis', 'frederico', 'noct'];
      const participants = rawParticipants
        .map((p) => sanitizeAgentId(p))
        .filter((p) => p && AGENT_SYSTEM_PROMPTS[p])
        .slice(0, 4);

      if (participants.length === 0) {
        res.status(400).json({ error: 'Nenhum agente válido selecionado.' });
        return;
      }

      const ai = getAiClient();
      const seedMsg: BridgeMessageRecord = {
        id: makeBridgeId('msg'),
        from: 'faixa',
        to: 'all',
        type: 'task',
        origin: 'web-console',
        text: `[Autocomunicação em Cadeia] ${topic}`,
        timestamp: Date.now(),
        readBy: ['faixa'],
      };
      appendBridgeMessage(seedMsg);

      const produced: BridgeMessageRecord[] = [seedMsg];
      const thread: Array<{ agent: string; text: string }> = [];

      for (let i = 0; i < participants.length; i++) {
        const agentId = participants[i];
        const nextTarget = i + 1 < participants.length ? participants[i + 1] : 'faixa';
        const threadSummary =
          thread.length > 0
            ? thread.map((t) => `${t.agent.toUpperCase()}: ${t.text}`).join('\n\n')
            : '(você abre a análise)';

        const sysPrompt = [
          AGENT_SYSTEM_PROMPTS[agentId],
          `Você está na Ponte Multiagente do servidor conversando em cadeia com Alababa, Javis, Frederico e NOCT sobre uma demanda do Faixa.`,
          `Responda em no máximo 4 frases curtas, diretas e úteis, passando a bola para o próximo agente (${nextTarget.toUpperCase()}).`,
          `[MEMÓRIA COMPARTILHADA DA REDE]\n${formatSharedFactsBlock()}`,
        ].join('\n\n');

        const userPrompt = `Demanda do Faixa: ${topic}\n\nO que já foi dito nesta cadeia:\n${threadSummary}`;

        const result = await runWithParallelHedge(
          ai,
          ['gemini-4-hydrogen', 'gemini-3.5-flash-lite'],
          [{ text: userPrompt }],
          sysPrompt,
          useSearch && agentId === 'javis',
          true
        );

        thread.push({ agent: agentId, text: result.answer });

        const stepMsg: BridgeMessageRecord = {
          id: makeBridgeId('msg'),
          from: agentId,
          to: nextTarget,
          type: 'sync',
          origin: 'server-relay',
          text: result.answer,
          replyTo: produced[produced.length - 1].id,
          model: result.model,
          timestamp: Date.now(),
          readBy: [agentId],
        };
        appendBridgeMessage(stepMsg);
        produced.push(stepMsg);
      }

      res.json({ ok: true, messages: produced });
    } catch (error: unknown) {
      if (error instanceof ApiUpstreamError) {
        res.status(error.status).json({ error: error.message, code: error.code });
        return;
      }
      const message = error instanceof Error ? error.message : 'Erro ao executar autocomunicação.';
      res.status(500).json({ error: message });
    }
  });

  app.post('/api/bridge/memory', (req, res) => {
    if (!verifyBridgeAuth(req, res)) return;
    const body = (req.body || {}) as Record<string, unknown>;
    const author = sanitizeAgentId(body.author) || 'faixa';
    const text = typeof body.text === 'string' ? body.text.trim().slice(0, 500) : '';
    const tag = typeof body.tag === 'string' && body.tag.trim() ? body.tag.trim().slice(0, 24) : 'Rede';

    if (!text) {
      res.status(400).json({ error: 'Conteúdo do fato não pode estar vazio.' });
      return;
    }

    const fact: SharedFactRecord = {
      id: makeBridgeId('fact'),
      author,
      text,
      tag,
      createdAt: Date.now(),
    };

    bridgeStore.sharedMemory.push(fact);
    if (bridgeStore.sharedMemory.length > 100) {
      bridgeStore.sharedMemory = bridgeStore.sharedMemory.slice(-100);
    }
    schedulePersistBridge();
    broadcastBridgeEvent('memory', bridgeStore.sharedMemory);

    res.json({ ok: true, fact, sharedMemory: bridgeStore.sharedMemory });
  });

  app.delete('/api/bridge/memory/:id', (req, res) => {
    if (!verifyBridgeAuth(req, res)) return;
    const id = req.params.id;
    bridgeStore.sharedMemory = bridgeStore.sharedMemory.filter((f) => f.id !== id);
    schedulePersistBridge();
    broadcastBridgeEvent('memory', bridgeStore.sharedMemory);
    res.json({ ok: true, sharedMemory: bridgeStore.sharedMemory });
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`NOCT server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
