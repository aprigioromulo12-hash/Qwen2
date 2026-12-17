import 'dotenv/config';
import express from 'express';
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
