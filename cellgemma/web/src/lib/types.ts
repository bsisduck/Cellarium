export type Kind = 'drug' | 'knockdown';
export type Dataset = 'tahoe' | 'k562';
export type Scenario = 'A' | 'B';
export type Row = {
  gene: string;
  control: number;
  baseline: number;
  expression: number;
  residual: number;
  change: number;
  residual_direction?: 'up' | 'down';
  residual_rank?: number;
};

export type Result = {
  schema_version: 2;
  mode: 'demo' | 'model';
  kind: Kind;
  dataset: Dataset | 'synthetic';
  control_fingerprint: string;
  provenance: string;
  perturbation: string;
  rows: Row[];
  raw: string;
  truncated: boolean;
  units: string;
  notice: string;
  seconds?: number;
  tokens?: number;
  model_repo?: string;
  model_revision?: string | null;
  seed?: number;
  temperature?: number;
  max_tokens?: number;
};

export type EngineState = {
  version?: number;
  model: 'not_loaded' | 'loading' | 'ready' | 'error';
  model_repo?: string;
  cached?: boolean | null;
  download_bytes?: number;
  cached_bytes?: number | null;
  free_bytes?: number | null;
  job: null | {
    id: string;
    action: string;
    status: 'queued' | 'running' | 'done' | 'error' | 'cancelled';
    message: string;
    tokens: number;
    phase?: 'download' | 'load';
    downloaded_bytes?: number;
    total_bytes?: number;
    result?: Result;
  };
};

export type Expression = { genes: string[]; expression: number[] };

export type Prediction = {
  cell_index: number;
  max_tokens: number;
  temperature: number;
  seed: number;
} & (Expression | { genes?: never; expression?: never }) & (
  | { kind: 'drug'; dataset: 'tahoe'; perturbation: string; knockdown_gene?: never }
  | { kind: 'knockdown'; dataset: 'k562'; perturbation: ''; knockdown_gene: string }
);
