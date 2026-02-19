// ── Plan types ──────────────────────────────────────────────

export interface Plan {
  project: ProjectMeta;
  phases: Phase[];
}

export interface ProjectMeta {
  name: string;
  description: string;
  tech_stack: string[];
  conventions: string[];
}

export interface Phase {
  id: string;
  name: string;
  description: string;
  tasks: Task[];
}

export interface Task {
  id: string;
  name: string;
  prompt: string;
  dependencies: string[];
  validation: TaskValidation;
  context: TaskContext;
}

export interface TaskValidation {
  commands: string[];
}

export interface TaskContext {
  prd_sections: string[];
  files: string[];
}

// ── State types ─────────────────────────────────────────────

export type ProjectStatus = "initialized" | "planning" | "planned" | "running" | "paused" | "completed" | "failed";
export type TaskStatus = "pending" | "running" | "completed" | "failed" | "skipped";

export interface TaskResult {
  status: TaskStatus;
  startedAt: string;
  completedAt?: string;
  retries: number;
  error?: string;
  costEstimate?: string;
}

export interface ProjectSettings {
  maxRetriesPerTask: number;
  model: string;
  planningModel: string;
  budgetUsd: number;
  maxTurns: number;
}

export interface ProjectState {
  projectId: string;
  status: ProjectStatus;
  prdFile: string;
  outputDir: string;
  currentTask: string | null;
  completedTasks: string[];
  failedTasks: string[];
  taskResults: Record<string, TaskResult>;
  startedAt: string;
  completedAt?: string;
  totalTasks: number;
  settings: ProjectSettings;
}

// ── Executor types ──────────────────────────────────────────

export interface ClaudeStreamEvent {
  type: string;
  subtype?: string;
  message?: { content: { type: string; text?: string }[] };
  content_block?: { type: string; text?: string };
  delta?: { type: string; text?: string };
  result?: ClaudeResult;
  session_id?: string;
}

export interface ClaudeResult {
  is_error: boolean;
  total_cost_usd: number;
  num_turns: number;
  duration_ms: number;
  duration_api_ms: number;
}

export interface ExecutionResult {
  success: boolean;
  cost: number;
  turns: number;
  durationMs: number;
  error?: string;
}

// ── Context Curator types ───────────────────────────────────

export interface CuratedContext {
  systemPrompt: string;
  taskPrompt: string;
}

// ── CLI types ───────────────────────────────────────────────

export interface InitOptions {
  outputDir: string;
}

export interface PlanOptions {
  model: string;
}

export interface RunOptions {
  phase?: string;
  budget?: number;
  model: string;
  maxTurns: number;
}

export const DEFAULT_SETTINGS: ProjectSettings = {
  maxRetriesPerTask: 3,
  model: "sonnet",
  planningModel: "sonnet",
  budgetUsd: 20,
  maxTurns: 50,
};
