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

export type WorkspaceTab = 'chat' | 'servido' | 'memory' | 'settings';
