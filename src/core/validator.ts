import { spawn } from "node:child_process";
import { log } from "../logger.js";
import type { TaskValidation } from "../types.js";

export interface ValidationResult {
  passed: boolean;
  results: CommandResult[];
}

export interface CommandResult {
  command: string;
  exitCode: number;
  stdout: string;
  stderr: string;
  passed: boolean;
}

/**
 * Runs all validation commands for a task and reports results.
 */
export async function validate(
  validation: TaskValidation,
  workDir: string,
): Promise<ValidationResult> {
  if (!validation.commands || validation.commands.length === 0) {
    log.dim("No validation commands — skipping validation");
    return { passed: true, results: [] };
  }

  const results: CommandResult[] = [];
  let allPassed = true;

  for (const cmd of validation.commands) {
    log.dim(`Running: ${cmd}`);
    const result = await runCommand(cmd, workDir);
    results.push(result);

    if (result.passed) {
      log.success(`Validation passed: ${cmd}`);
    } else {
      log.error(`Validation failed: ${cmd} (exit code ${result.exitCode})`);
      allPassed = false;
    }
  }

  return { passed: allPassed, results };
}

/**
 * Formats validation errors into a string for retry context.
 */
export function formatValidationErrors(result: ValidationResult): string {
  const failed = result.results.filter((r) => !r.passed);
  return failed
    .map((r) => {
      const output = [r.stdout, r.stderr].filter(Boolean).join("\n");
      return `Command: ${r.command}\nExit code: ${r.exitCode}\nOutput:\n${output}`;
    })
    .join("\n\n---\n\n");
}

function runCommand(command: string, cwd: string): Promise<CommandResult> {
  return new Promise((resolve) => {
    const child = spawn("sh", ["-c", command], {
      cwd,
      stdio: ["ignore", "pipe", "pipe"],
      timeout: 120_000,
    });

    let stdout = "";
    let stderr = "";

    child.stdout.on("data", (data: Buffer) => {
      stdout += data.toString();
    });

    child.stderr.on("data", (data: Buffer) => {
      stderr += data.toString();
    });

    child.on("close", (code) => {
      // Truncate long outputs to keep context manageable
      const maxLen = 5000;
      resolve({
        command,
        exitCode: code ?? 1,
        stdout: stdout.length > maxLen ? stdout.slice(-maxLen) : stdout,
        stderr: stderr.length > maxLen ? stderr.slice(-maxLen) : stderr,
        passed: code === 0,
      });
    });

    child.on("error", (err) => {
      resolve({
        command,
        exitCode: 1,
        stdout: "",
        stderr: err.message,
        passed: false,
      });
    });
  });
}
