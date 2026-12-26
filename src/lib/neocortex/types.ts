export type NeocortexAxis =
  | 'identity'
  | 'episodic'
  | 'relational'
  | 'reconsolidation'
  | 'tensions'
  | 'epistemic_honesty';

export interface ChatMLMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

export interface NeocortexTrainingExample {
  axis: NeocortexAxis;
  sourceRef?: string;
  messages: ChatMLMessage[];
}

export interface CompiledNeocortexDataset {
  userName: string;
  generatedAt: string;
  datasetHash: string;
  totalExamples: number;
  trainExamples: NeocortexTrainingExample[];
  validExamples: NeocortexTrainingExample[];
  estimatedTokens: number;
  qualityScore: number; // 0-100
  qualityNotes: string[];
  axisCounts: Record<NeocortexAxis, number>;
  sourceStats: {
    entriesUsed: number;
    entitiesUsed: number;
    factsUsed: number;
    heuristicsUsed: number;
    perspectivesUsed: number;
  };
  samplePreviews: Array<{
    axis: NeocortexAxis;
    prompt: string;
    response: string;
  }>;
  ollamaModelfile: string;
  mlxTrainCommand: string;
}

export interface NeocortexBaseModelPreset {
  id: string;
  label: string;
  hfRepo: string;
  approxDownloadGb: number;
  recommendedRamGb: number;
  estimatedTrainSec: string;
  description: string;
}

export const NEOCORTEX_BASE_MODELS: NeocortexBaseModelPreset[] = [
  {
    id: 'qwen2.5-1.5b-4bit',
    label: 'Qwen 2.5 1.5B (Fast · 4-bit)',
    hfRepo: 'mlx-community/Qwen2.5-1.5B-Instruct-4bit',
    approxDownloadGb: 0.9,
    recommendedRamGb: 8,
    estimatedTrainSec: '~45–90s on M1 Pro',
    description: 'Compact, crisp instruction following & rapid nightly sleep consolidation.',
  },
  {
    id: 'qwen2.5-3b-4bit',
    label: 'Qwen 2.5 3B (Balanced · 4-bit)',
    hfRepo: 'mlx-community/Qwen2.5-3B-Instruct-4bit',
    approxDownloadGb: 1.8,
    recommendedRamGb: 16,
    estimatedTrainSec: '~2–3 min on M1 Pro',
    description: 'Richer voice nuance, deeper reasoning, ideal daily Neocortex for 16GB Macs.',
  },
  {
    id: 'llama3.2-3b-4bit',
    label: 'Llama 3.2 3B (Conversational · 4-bit)',
    hfRepo: 'mlx-community/Llama-3.2-3B-Instruct-4bit',
    approxDownloadGb: 1.8,
    recommendedRamGb: 16,
    estimatedTrainSec: '~2–3 min on M1 Pro',
    description: 'Warm, natural conversational cadence for 1st-person Virtual Twin dialogue.',
  },
];

export interface LossPoint {
  step: number;
  trainLoss?: number;
  valLoss?: number;
  tokensPerSec?: number;
  peakMemoryGb?: number;
}

export interface NeocortexEvalProbe {
  prompt: string;
  response: string;
  latencyMs?: number;
}

export interface NeocortexSnapshotManifest {
  id: string;
  ownerUserId?: string;
  version: number;
  label: string;
  createdAt: string;
  userName: string;
  baseModel: string;
  adapterFile: string;
  adapterSizeBytes: number;
  loraRank: number;
  loraLayers: number;
  iters: number;
  learningRate: number;
  datasetHash: string;
  trainCount: number;
  validCount: number;
  initialTrainLoss: number | null;
  finalTrainLoss: number | null;
  initialValLoss: number | null;
  finalValLoss: number | null;
  durationSeconds: number;
  peakMemoryGb: number | null;
  lossCurve: LossPoint[];
  evalProbes: NeocortexEvalProbe[];
  axisCounts?: Record<string, number>;
}

export interface NeocortexJobStatus {
  jobId: string;
  snapshotId: string;
  state: 'idle' | 'preparing' | 'downloading' | 'training' | 'evaluating' | 'complete' | 'error' | 'cancelled';
  pid?: number | null;
  startedAt: string;
  updatedAt: string;
  baseModel: string;
  step: number;
  totalSteps: number;
  progressPct: number;
  trainLoss: number | null;
  valLoss: number | null;
  tokensPerSec: number | null;
  peakMemoryGb: number | null;
  etaSeconds: number | null;
  message: string;
  error?: string | null;
  lossCurve: LossPoint[];
  logs: string[];
}

export interface NeocortexHardwareInfo {
  platform: string;
  arch: string;
  isAppleSilicon: boolean;
  chipName: string;
  totalMemoryGb: number;
  mlxInstalled: boolean;
  mlxVersion: string | null;
  mlxLmVersion: string | null;
  pythonPath: string | null;
}

export interface NeocortexServerStatus {
  running: boolean;
  url: string;
  pid: number | null;
  baseModel: string | null;
  activeSnapshotId: string | null;
  adapterLoaded: boolean;
  startedAt: string | null;
}

export interface NeocortexPreferences {
  enabled: boolean;
  activeSnapshotId: string | null;
  serverUrl: string;
  baseModel: string;
  updatedAt: string;
}
