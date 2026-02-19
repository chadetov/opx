import fs from "node:fs";
import path from "node:path";
import { v4 as uuid } from "uuid";
import type { ProjectState, ProjectSettings, TaskResult, TaskStatus, ProjectStatus } from "../types.js";
import { DEFAULT_SETTINGS } from "../types.js";

const OPX_DIR = ".opx";
const STATE_FILE = "state.json";
const PLAN_FILE = "plan.yaml";
const PRD_FILE = "prd.md";

export function opxDir(base: string = process.cwd()): string {
  return path.join(base, OPX_DIR);
}

export function statePath(base: string = process.cwd()): string {
  return path.join(opxDir(base), STATE_FILE);
}

export function planPath(base: string = process.cwd()): string {
  return path.join(opxDir(base), PLAN_FILE);
}

export function prdPath(base: string = process.cwd()): string {
  return path.join(opxDir(base), PRD_FILE);
}

export function ensureOpxDir(base: string = process.cwd()): void {
  const dir = opxDir(base);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
}

export function createState(
  prdFile: string,
  outputDir: string,
  settingsOverrides: Partial<ProjectSettings> = {},
): ProjectState {
  return {
    projectId: uuid(),
    status: "initialized",
    prdFile,
    outputDir: path.resolve(outputDir),
    currentTask: null,
    completedTasks: [],
    failedTasks: [],
    taskResults: {},
    startedAt: new Date().toISOString(),
    totalTasks: 0,
    settings: { ...DEFAULT_SETTINGS, ...settingsOverrides },
  };
}

export function saveState(state: ProjectState, base: string = process.cwd()): void {
  ensureOpxDir(base);
  fs.writeFileSync(statePath(base), JSON.stringify(state, null, 2) + "\n");
}

export function loadState(base: string = process.cwd()): ProjectState {
  const fp = statePath(base);
  if (!fs.existsSync(fp)) {
    throw new Error(`No opx project found. Run "opx init <prd-file>" first.`);
  }
  return JSON.parse(fs.readFileSync(fp, "utf-8"));
}

export function stateExists(base: string = process.cwd()): boolean {
  return fs.existsSync(statePath(base));
}

export function updateStatus(state: ProjectState, status: ProjectStatus): ProjectState {
  return { ...state, status };
}

export function markTaskStarted(state: ProjectState, taskId: string): ProjectState {
  const result: TaskResult = {
    status: "running",
    startedAt: new Date().toISOString(),
    retries: state.taskResults[taskId]?.retries ?? 0,
  };
  return {
    ...state,
    currentTask: taskId,
    taskResults: { ...state.taskResults, [taskId]: result },
  };
}

export function markTaskCompleted(
  state: ProjectState,
  taskId: string,
  costEstimate?: string,
): ProjectState {
  const existing = state.taskResults[taskId];
  const result: TaskResult = {
    ...existing,
    status: "completed",
    completedAt: new Date().toISOString(),
    costEstimate,
  };
  return {
    ...state,
    currentTask: null,
    completedTasks: [...state.completedTasks, taskId],
    failedTasks: state.failedTasks.filter((id) => id !== taskId),
    taskResults: { ...state.taskResults, [taskId]: result },
  };
}

export function markTaskFailed(
  state: ProjectState,
  taskId: string,
  error: string,
): ProjectState {
  const existing = state.taskResults[taskId];
  const result: TaskResult = {
    ...existing,
    status: "failed",
    completedAt: new Date().toISOString(),
    retries: (existing?.retries ?? 0) + 1,
    error,
  };
  const failedTasks = state.failedTasks.includes(taskId)
    ? state.failedTasks
    : [...state.failedTasks, taskId];
  return {
    ...state,
    currentTask: null,
    failedTasks,
    taskResults: { ...state.taskResults, [taskId]: result },
  };
}

export function savePlan(yamlContent: string, base: string = process.cwd()): void {
  ensureOpxDir(base);
  fs.writeFileSync(planPath(base), yamlContent);
}

export function loadPlan(base: string = process.cwd()): string {
  const fp = planPath(base);
  if (!fs.existsSync(fp)) {
    throw new Error(`No plan found. Run "opx plan" first.`);
  }
  return fs.readFileSync(fp, "utf-8");
}

export function planExists(base: string = process.cwd()): boolean {
  return fs.existsSync(planPath(base));
}

export function savePrd(content: string, base: string = process.cwd()): void {
  ensureOpxDir(base);
  fs.writeFileSync(prdPath(base), content);
}

export function loadPrd(base: string = process.cwd()): string {
  const fp = prdPath(base);
  if (!fs.existsSync(fp)) {
    throw new Error(`No PRD found in .opx/. Run "opx init <prd-file>" first.`);
  }
  return fs.readFileSync(fp, "utf-8");
}
