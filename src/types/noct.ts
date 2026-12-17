export type ChatRole = 'faixa' | 'luna' | 'sistema';

export type NoctMode =
  | 'normal'
  | 'pedagogo'
  | 'bussola'
  | 'aprender'
  | 'estrategia'
  | 'psicologia'
  | 'code'
  | 'matematica'
  | 'blindagem'
  | 'buscar';

export interface GroundingSource {
  title: string;
  uri: string;
}

export interface MemoryEntry {
  id: string;
  role: ChatRole;
  text: string;
  data: string;
  model?: string;
  fallback?: boolean;
  sources?: GroundingSource[];
  attachmentNames?: string[];
}

export interface PendingAttachment {
  id: string;
  name: string;
  mimeType: string;
  dataBase64?: string;
  textContent?: string;
  previewUrl?: string;
}

export interface NoctConfig {
  profile: 'faixa' | 'pedagoga';
  personaName: string;
  fast3s: boolean;
  crt: boolean;
  direct: boolean;
  learn: boolean;
  webSearch: boolean;
  autoSpeak: boolean;
}

export type WorkspaceTab = 'chat' | 'bridge' | 'servido' | 'memory' | 'settings';

export type AgentId = 'noct' | 'alababa' | 'javis' | 'frederico' | string;

export interface BridgeAgent {
  id: AgentId;
  name: string;
  role: string;
  platform: string;
  packageId: string;
  version?: string;
  capabilities: string[];
  lastSeen: number | null;
  source: 'server' | 'apk-live' | 'apk-awaiting';
  online: boolean;
}

export interface BridgeMessage {
  id: string;
  from: AgentId;
  to: AgentId;
  type: 'chat' | 'task' | 'relay' | 'sync';
  origin: 'apk-live' | 'web-console' | 'server-relay';
  text: string;
  replyTo?: string;
  model?: string;
  timestamp: number;
  readBy: string[];
}

export interface SharedMemoryFact {
  id: string;
  author: string;
  text: string;
  tag: string;
  createdAt: number;
}

export interface BridgeStatusResponse {
  agents: BridgeAgent[];
  messages: BridgeMessage[];
  sharedMemory: SharedMemoryFact[];
  serverTime: number;
  tokenRequired: boolean;
}

