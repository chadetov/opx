import { spawn } from "node:child_process";
import YAML from "yaml";
import type { Plan } from "../types.js";
import { buildPlanningPrompt } from "../prompts.js";
import { log, spinner } from "../logger.js";

/**
 * Sends the PRD to Claude Code for analysis and returns a structured plan.
 */
export async function generatePlan(prdContent: string, model: string): Promise<{ plan: Plan; rawYaml: string }> {
  const prompt = buildPlanningPrompt(prdContent);

  log.info(`Generating plan using model: ${model}`);
  const spin = spinner("Claude is analyzing the PRD and creating a task plan...");

  const output = await runClaude(prompt, model);

  spin.stop();

  // Extract YAML from output — Claude may wrap it in markdown fences
  const yamlContent = extractYaml(output);

  try {
    const plan = YAML.parse(yamlContent) as Plan;
    validatePlan(plan);
    return { plan, rawYaml: yamlContent };
  } catch (err) {
    throw new Error(
      `Failed to parse plan YAML: ${err instanceof Error ? err.message : String(err)}\n\nRaw output:\n${output.slice(0, 2000)}`,
    );
  }
}

/**
 * Parse a YAML plan string into a Plan object.
 */
export function parsePlan(yamlContent: string): Plan {
  const plan = YAML.parse(yamlContent) as Plan;
  validatePlan(plan);
  return plan;
}

/**
 * Count total tasks across all phases.
 */
export function countTasks(plan: Plan): number {
  return plan.phases.reduce((sum, phase) => sum + phase.tasks.length, 0);
}

/**
 * Get all tasks in dependency order (flattened from phases).
 */
export function getTasksInOrder(plan: Plan): { phaseId: string; task: import("../types.js").Task }[] {
  const result: { phaseId: string; task: import("../types.js").Task }[] = [];
  for (const phase of plan.phases) {
    for (const task of phase.tasks) {
      result.push({ phaseId: phase.id, task });
    }
  }
  return result;
}

function validatePlan(plan: Plan): void {
  if (!plan.project) throw new Error("Plan missing 'project' field");
  if (!plan.phases || !Array.isArray(plan.phases)) throw new Error("Plan missing 'phases' array");

  const taskIds = new Set<string>();
  for (const phase of plan.phases) {
    if (!phase.id) throw new Error("Phase missing 'id'");
    if (!phase.tasks || !Array.isArray(phase.tasks)) throw new Error(`Phase ${phase.id} missing 'tasks' array`);

    for (const task of phase.tasks) {
      if (!task.id) throw new Error(`Task in phase ${phase.id} missing 'id'`);
      if (!task.prompt) throw new Error(`Task ${task.id} missing 'prompt'`);
      if (taskIds.has(task.id)) throw new Error(`Duplicate task id: ${task.id}`);
      taskIds.add(task.id);

      // Ensure defaults
      task.dependencies = task.dependencies ?? [];
      task.validation = task.validation ?? { commands: [] };
      task.context = task.context ?? { prd_sections: [], files: [] };
    }
  }

  // Validate dependencies reference existing tasks
  for (const phase of plan.phases) {
    for (const task of phase.tasks) {
      for (const dep of task.dependencies) {
        if (!taskIds.has(dep)) {
          throw new Error(`Task ${task.id} depends on unknown task: ${dep}`);
        }
      }
    }
  }
}

function extractYaml(output: string): string {
  // Try to extract from markdown fences first
  const fenceMatch = output.match(/```(?:ya?ml)?\s*\n([\s\S]*?)\n```/);
  if (fenceMatch) return fenceMatch[1].trim();

  // Look for the start of YAML content
  const yamlStart = output.indexOf("project:");
  if (yamlStart !== -1) return output.slice(yamlStart).trim();

  // Return as-is and let YAML parser handle it
  return output.trim();
}

function runClaude(prompt: string, model: string): Promise<string> {
  return new Promise((resolve, reject) => {
    // Unset CLAUDE_CODE so we can run inside/outside Claude Code
    const env = { ...process.env };
    delete env.CLAUDE_CODE;

    const args = [
      "-p", prompt,
      "--output-format", "stream-json",
      "--model", model,
      "--max-turns", "30",
    ];

    const child = spawn("claude", args, {
      env,
      stdio: ["ignore", "pipe", "pipe"],
    });

    let output = "";
    let stderrOutput = "";

    child.stdout.on("data", (data: Buffer) => {
      const lines = data.toString().split("\n").filter(Boolean);
      for (const line of lines) {
        try {
          const event = JSON.parse(line);
          if (event.type === "assistant" && event.message?.content) {
            for (const block of event.message.content) {
              if (block.type === "text") {
                output += block.text;
              }
            }
          }
        } catch {
          // Non-JSON line, skip
        }
      }
    });

    child.stderr.on("data", (data: Buffer) => {
      stderrOutput += data.toString();
    });

    child.on("close", (code) => {
      if (code !== 0 && !output) {
        reject(new Error(`Claude exited with code ${code}: ${stderrOutput}`));
      } else {
        resolve(output);
      }
    });

    child.on("error", (err) => {
      reject(new Error(`Failed to spawn claude: ${err.message}. Is Claude Code CLI installed?`));
    });
  });
}
