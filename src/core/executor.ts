import { spawn } from "node:child_process";
import chalk from "chalk";
import type { ExecutionResult, ClaudeStreamEvent, Plan, Task, ProjectState } from "../types.js";
import { curateContext, curateRetryContext } from "./context-curator.js";
import { validate, formatValidationErrors } from "./validator.js";
import {
  loadState,
  saveState,
  markTaskStarted,
  markTaskCompleted,
  markTaskFailed,
  loadPlan,
  loadPrd,
} from "./state.js";
import { parsePlan, getTasksInOrder, countTasks } from "./planner.js";
import { log, spinner } from "../logger.js";

/**
 * Executes the full plan, task by task.
 */
export async function executePlan(options: {
  phase?: string;
  model: string;
  maxTurns: number;
  budget?: number;
}): Promise<void> {
  let state = loadState();
  const planYaml = loadPlan();
  const plan = parsePlan(planYaml);
  const prdContent = loadPrd();

  state = { ...state, status: "running", totalTasks: countTasks(plan) };
  saveState(state);

  const allTasks = getTasksInOrder(plan);
  let totalCost = 0;

  // Filter to specific phase if requested
  const tasks = options.phase
    ? allTasks.filter((t) => t.phaseId === options.phase)
    : allTasks;

  log.header("Executing Plan");
  log.table([
    ["Total tasks", String(tasks.length)],
    ["Model", options.model],
    ["Max turns/task", String(options.maxTurns)],
    ["Budget", options.budget ? `$${options.budget}` : "unlimited"],
  ]);
  log.blank();

  let taskIndex = 0;
  for (const { phaseId, task } of tasks) {
    taskIndex++;

    // Skip completed tasks
    if (state.completedTasks.includes(task.id)) {
      log.dim(`Skipping ${task.id} (already completed)`);
      continue;
    }

    // Check dependencies
    const unmetDeps = task.dependencies.filter((dep) => !state.completedTasks.includes(dep));
    if (unmetDeps.length > 0) {
      log.warn(`Skipping ${task.id} — unmet dependencies: ${unmetDeps.join(", ")}`);
      continue;
    }

    // Budget check
    if (options.budget && totalCost >= options.budget) {
      log.warn(`Budget limit reached ($${totalCost.toFixed(2)} / $${options.budget})`);
      state = { ...state, status: "paused" };
      saveState(state);
      return;
    }

    log.blank();
    log.step(taskIndex, tasks.length, `${chalk.bold(task.name)} ${chalk.dim(`(${task.id})`)}`);

    // Execute with retries
    const maxRetries = state.settings.maxRetriesPerTask;
    let attempt = 0;
    let success = false;

    while (attempt <= maxRetries && !success) {
      attempt++;
      state = markTaskStarted(state, task.id);
      saveState(state);

      // Build prompt
      const prompt = attempt === 1
        ? curateContext(task, plan, state, prdContent)
        : curateRetryContext(
            task,
            plan,
            state,
            prdContent,
            state.taskResults[task.id]?.error ?? "",
            attempt,
          );

      // Execute via claude -p
      const result = await executeClaudeTask(prompt, options.model, options.maxTurns, state.outputDir);
      totalCost += result.cost;

      if (!result.success) {
        log.error(`Task execution failed: ${result.error}`);
        state = markTaskFailed(state, task.id, result.error ?? "Unknown error");
        saveState(state);

        if (attempt <= maxRetries) {
          log.warn(`Retrying (${attempt}/${maxRetries})...`);
        }
        continue;
      }

      // Validate
      if (task.validation.commands.length > 0) {
        log.dim("Running validation...");
        const valResult = await validate(task.validation, state.outputDir);

        if (!valResult.passed) {
          const errors = formatValidationErrors(valResult);
          log.error("Validation failed");
          state = markTaskFailed(state, task.id, errors);
          saveState(state);

          if (attempt <= maxRetries) {
            log.warn(`Retrying with error context (${attempt}/${maxRetries})...`);
          }
          continue;
        }
      }

      // Success!
      success = true;
      const costStr = `~$${result.cost.toFixed(2)}`;
      state = markTaskCompleted(state, task.id, costStr);
      saveState(state);

      log.success(`Completed ${task.id} (${costStr}, ${result.turns} turns)`);
    }

    if (!success) {
      log.error(`Task ${task.id} failed after ${maxRetries} retries. Pausing execution.`);
      state = { ...state, status: "paused" };
      saveState(state);
      return;
    }
  }

  // All done
  state = { ...state, status: "completed", completedAt: new Date().toISOString() };
  saveState(state);

  log.blank();
  log.header("Execution Complete");
  log.success(`All ${tasks.length} tasks completed successfully`);
  log.info(`Total estimated cost: ~$${totalCost.toFixed(2)}`);
}

/**
 * Spawns a single claude -p process for one task.
 */
export async function executeClaudeTask(
  prompt: string,
  model: string,
  maxTurns: number,
  workDir: string,
): Promise<ExecutionResult> {
  return new Promise((resolve) => {
    const env = { ...process.env };
    delete env.CLAUDE_CODE;

    const args = [
      "-p", prompt,
      "--output-format", "stream-json",
      "--model", model,
      "--allowedTools", "Bash Edit Read Write Glob Grep",
      "--dangerously-skip-permissions",
      "--max-turns", String(maxTurns),
    ];

    const spin = spinner("Claude is working...");

    const child = spawn("claude", args, {
      env,
      cwd: workDir,
      stdio: ["ignore", "pipe", "pipe"],
    });

    let lastText = "";
    let cost = 0;
    let turns = 0;
    let durationMs = 0;
    let stderrOutput = "";

    child.stdout.on("data", (data: Buffer) => {
      const lines = data.toString().split("\n").filter(Boolean);
      for (const line of lines) {
        try {
          const event: ClaudeStreamEvent = JSON.parse(line);

          // Show progress from assistant messages
          if (event.type === "assistant" && event.message?.content) {
            for (const block of event.message.content) {
              if (block.type === "text" && block.text) {
                lastText = block.text.slice(0, 100);
                spin.text = lastText.replace(/\n/g, " ");
              }
            }
          }

          // Capture result stats
          if (event.type === "result" && event.result) {
            cost = event.result.total_cost_usd ?? 0;
            turns = event.result.num_turns ?? 0;
            durationMs = event.result.duration_ms ?? 0;
          }
        } catch {
          // Non-JSON line
        }
      }
    });

    child.stderr.on("data", (data: Buffer) => {
      stderrOutput += data.toString();
    });

    child.on("close", (code) => {
      spin.stop();
      if (code !== 0) {
        resolve({
          success: false,
          cost,
          turns,
          durationMs,
          error: stderrOutput || `claude exited with code ${code}`,
        });
      } else {
        resolve({ success: true, cost, turns, durationMs });
      }
    });

    child.on("error", (err) => {
      spin.stop();
      resolve({
        success: false,
        cost: 0,
        turns: 0,
        durationMs: 0,
        error: `Failed to spawn claude: ${err.message}`,
      });
    });
  });
}
