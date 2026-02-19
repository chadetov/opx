import { Command } from "commander";
import fs from "node:fs";
import path from "node:path";
import chalk from "chalk";
import { log } from "./logger.js";
import {
  createState,
  saveState,
  loadState,
  stateExists,
  savePrd,
  savePlan,
  loadPrd,
  planExists,
  ensureOpxDir,
} from "./core/state.js";
import { generatePlan, parsePlan, countTasks, getTasksInOrder } from "./core/planner.js";
import { executePlan } from "./core/executor.js";
import { buildAnalyzePrompt } from "./prompts.js";
import type { InitOptions, PlanOptions, RunOptions } from "./types.js";
import { DEFAULT_SETTINGS } from "./types.js";

const program = new Command();

program
  .name("opx")
  .description("Autonomous Project Delivery Engine — drives Claude Code through structured task graphs")
  .version("0.1.0");

// ── init ────────────────────────────────────────────────────

program
  .command("init <prd-file>")
  .description("Initialize a new opx project from a PRD file")
  .option("-o, --output-dir <dir>", "Project output directory", ".")
  .action(async (prdFile: string, opts: { outputDir: string }) => {
    try {
      const resolvedPrd = path.resolve(prdFile);
      if (!fs.existsSync(resolvedPrd)) {
        log.error(`PRD file not found: ${resolvedPrd}`);
        process.exit(1);
      }

      const outputDir = path.resolve(opts.outputDir);
      if (!fs.existsSync(outputDir)) {
        fs.mkdirSync(outputDir, { recursive: true });
      }

      // Copy PRD into .opx directory
      const prdContent = fs.readFileSync(resolvedPrd, "utf-8");
      ensureOpxDir();
      savePrd(prdContent);

      // Create initial state
      const state = createState(resolvedPrd, outputDir);
      saveState(state);

      log.success("Project initialized");
      log.table([
        ["PRD", resolvedPrd],
        ["Output dir", outputDir],
        ["Project ID", state.projectId],
        ["State", ".opx/state.json"],
      ]);
      log.blank();
      log.info(`Next: run ${chalk.bold("opx plan")} to generate the task plan`);
    } catch (err) {
      log.error(err instanceof Error ? err.message : String(err));
      process.exit(1);
    }
  });

// ── plan ────────────────────────────────────────────────────

program
  .command("plan")
  .description("Generate a structured task plan from the PRD")
  .option("-m, --model <model>", "Model to use for planning", DEFAULT_SETTINGS.planningModel)
  .action(async (opts: { model: string }) => {
    try {
      if (!stateExists()) {
        log.error('No opx project found. Run "opx init <prd-file>" first.');
        process.exit(1);
      }

      let state = loadState();
      const prdContent = loadPrd();

      state = { ...state, status: "planning" };
      saveState(state);

      const { plan, rawYaml } = await generatePlan(prdContent, opts.model);
      savePlan(rawYaml);

      const totalTasks = countTasks(plan);
      state = { ...state, status: "planned", totalTasks };
      saveState(state);

      log.success("Plan generated and saved to .opx/plan.yaml");
      log.blank();
      log.header("Plan Summary");
      log.table([
        ["Project", plan.project.name],
        ["Phases", String(plan.phases.length)],
        ["Total tasks", String(totalTasks)],
        ["Tech stack", plan.project.tech_stack.join(", ")],
      ]);
      log.blank();

      for (const phase of plan.phases) {
        log.info(`${chalk.bold(phase.name)} (${phase.tasks.length} tasks)`);
        for (const task of phase.tasks) {
          log.dim(`  ${task.id}: ${task.name}`);
        }
      }

      log.blank();
      log.info("Review .opx/plan.yaml and edit if needed.");
      log.info(`Then run ${chalk.bold("opx run")} to execute the plan.`);
    } catch (err) {
      log.error(err instanceof Error ? err.message : String(err));
      process.exit(1);
    }
  });

// ── run ─────────────────────────────────────────────────────

program
  .command("run")
  .description("Execute the plan autonomously")
  .option("-p, --phase <id>", "Run only a specific phase")
  .option("-b, --budget <usd>", "Maximum budget in USD", parseFloat)
  .option("-m, --model <model>", "Model for task execution", DEFAULT_SETTINGS.model)
  .option("--max-turns <n>", "Max turns per task", (v) => parseInt(v, 10), DEFAULT_SETTINGS.maxTurns)
  .action(async (opts: { phase?: string; budget?: number; model: string; maxTurns: number }) => {
    try {
      if (!stateExists()) {
        log.error('No opx project found. Run "opx init <prd-file>" first.');
        process.exit(1);
      }
      if (!planExists()) {
        log.error('No plan found. Run "opx plan" first.');
        process.exit(1);
      }

      await executePlan({
        phase: opts.phase,
        model: opts.model,
        maxTurns: opts.maxTurns,
        budget: opts.budget,
      });
    } catch (err) {
      log.error(err instanceof Error ? err.message : String(err));
      process.exit(1);
    }
  });

// ── status ──────────────────────────────────────────────────

program
  .command("status")
  .description("Show current project status and progress")
  .action(() => {
    try {
      if (!stateExists()) {
        log.error('No opx project found. Run "opx init <prd-file>" first.');
        process.exit(1);
      }

      const state = loadState();
      const completed = state.completedTasks.length;
      const failed = state.failedTasks.length;
      const total = state.totalTasks;
      const pending = total - completed - failed;

      log.header("Project Status");
      log.table([
        ["Status", statusColor(state.status)],
        ["Project ID", state.projectId],
        ["Output dir", state.outputDir],
        ["Model", state.settings.model],
        ["Started", state.startedAt],
      ]);
      log.blank();

      if (total > 0) {
        log.progress(completed, total, `${completed}/${total} tasks completed`);
        log.blank();
        log.table([
          ["Completed", chalk.green(String(completed))],
          ["Failed", failed > 0 ? chalk.red(String(failed)) : String(failed)],
          ["Pending", String(pending)],
          ["Current", state.currentTask ?? "(none)"],
        ]);
      }

      // Show cost breakdown if available
      const totalCost = Object.values(state.taskResults)
        .map((r) => parseFloat(r.costEstimate?.replace(/[~$]/g, "") ?? "0"))
        .reduce((a, b) => a + b, 0);

      if (totalCost > 0) {
        log.blank();
        log.info(`Total estimated cost: ~$${totalCost.toFixed(2)}`);
      }

      // Show failed tasks
      if (failed > 0) {
        log.blank();
        log.warn("Failed tasks:");
        for (const taskId of state.failedTasks) {
          const result = state.taskResults[taskId];
          log.error(`  ${taskId}: ${result?.error?.slice(0, 100) ?? "Unknown error"}`);
        }
      }
    } catch (err) {
      log.error(err instanceof Error ? err.message : String(err));
      process.exit(1);
    }
  });

// ── resume ──────────────────────────────────────────────────

program
  .command("resume")
  .description("Resume execution from the last completed task")
  .option("-m, --model <model>", "Model for task execution", DEFAULT_SETTINGS.model)
  .option("--max-turns <n>", "Max turns per task", (v) => parseInt(v, 10), DEFAULT_SETTINGS.maxTurns)
  .action(async (opts: { model: string; maxTurns: number }) => {
    try {
      if (!stateExists()) {
        log.error('No opx project found. Run "opx init <prd-file>" first.');
        process.exit(1);
      }
      if (!planExists()) {
        log.error('No plan found. Run "opx plan" first.');
        process.exit(1);
      }

      const state = loadState();
      log.info(`Resuming from ${state.completedTasks.length} completed tasks...`);

      // Clear failed tasks so they can be retried
      const resumedState = {
        ...state,
        status: "running" as const,
        failedTasks: [],
        currentTask: null,
      };
      saveState(resumedState);

      await executePlan({
        model: opts.model,
        maxTurns: opts.maxTurns,
      });
    } catch (err) {
      log.error(err instanceof Error ? err.message : String(err));
      process.exit(1);
    }
  });

// ── modernize ───────────────────────────────────────────────

program
  .command("modernize <source-dir>")
  .description("Analyze an existing codebase and create a modernization plan")
  .requiredOption("-t, --tech <stack>", 'Target tech stack (e.g., "Next.js 15, TypeScript, Tailwind")')
  .option("-o, --output-dir <dir>", "Output directory for modernized project", ".")
  .option("-m, --model <model>", "Model for analysis", DEFAULT_SETTINGS.planningModel)
  .action(async (sourceDir: string, opts: { tech: string; outputDir: string; model: string }) => {
    try {
      const resolvedSource = path.resolve(sourceDir);
      if (!fs.existsSync(resolvedSource)) {
        log.error(`Source directory not found: ${resolvedSource}`);
        process.exit(1);
      }

      const outputDir = path.resolve(opts.outputDir);
      if (!fs.existsSync(outputDir)) {
        fs.mkdirSync(outputDir, { recursive: true });
      }

      // Create a synthetic PRD from the analyze prompt
      const analyzePrompt = buildAnalyzePrompt(resolvedSource, opts.tech);
      ensureOpxDir();
      savePrd(analyzePrompt);

      // Create state
      const state = createState(resolvedSource, outputDir);
      saveState(state);

      log.success("Modernization project initialized");
      log.info(`Source: ${resolvedSource}`);
      log.info(`Target stack: ${opts.tech}`);
      log.info(`Output dir: ${outputDir}`);
      log.blank();

      // Generate plan
      const { plan, rawYaml } = await generatePlan(analyzePrompt, opts.model);
      savePlan(rawYaml);

      const totalTasks = countTasks(plan);
      const updatedState = { ...state, status: "planned" as const, totalTasks };
      saveState(updatedState);

      log.success(`Modernization plan created with ${totalTasks} tasks across ${plan.phases.length} phases`);
      log.info(`Review .opx/plan.yaml, then run ${chalk.bold("opx run")} to execute.`);
    } catch (err) {
      log.error(err instanceof Error ? err.message : String(err));
      process.exit(1);
    }
  });

function statusColor(status: string): string {
  switch (status) {
    case "completed": return chalk.green(status);
    case "running": return chalk.blue(status);
    case "failed": return chalk.red(status);
    case "paused": return chalk.yellow(status);
    default: return status;
  }
}

export function run(argv: string[]) {
  program.parse(argv);
}
