import type { Task, Plan, ProjectState } from "../types.js";
import { buildTaskPrompt, buildRetryPrompt } from "../prompts.js";

/**
 * Curates a focused prompt for a specific task execution.
 * This is the key innovation — each Claude Code invocation gets only the context it needs.
 */
export function curateContext(
  task: Task,
  plan: Plan,
  state: ProjectState,
  prdContent: string,
): string {
  const relevantPrd = extractRelevantPrdSections(prdContent, task.context.prd_sections);
  return buildTaskPrompt(task, plan, state, prdContent, relevantPrd);
}

/**
 * Builds a retry prompt with error context appended.
 */
export function curateRetryContext(
  task: Task,
  plan: Plan,
  state: ProjectState,
  prdContent: string,
  errorOutput: string,
  attempt: number,
): string {
  const originalPrompt = curateContext(task, plan, state, prdContent);
  return buildRetryPrompt(task, originalPrompt, errorOutput, attempt);
}

/**
 * Extracts relevant sections from the PRD based on section IDs.
 * Sections are identified by markdown headings that fuzzy-match the section IDs.
 */
function extractRelevantPrdSections(prdContent: string, sectionIds: string[]): string {
  if (sectionIds.length === 0) return "";

  const sections: string[] = [];
  const lines = prdContent.split("\n");

  for (const sectionId of sectionIds) {
    const normalizedId = sectionId.toLowerCase().replace(/[-_]/g, " ");
    let capturing = false;
    let capturedLines: string[] = [];
    let captureLevel = 0;

    for (const line of lines) {
      const headingMatch = line.match(/^(#{1,6})\s+(.+)/);

      if (headingMatch) {
        const level = headingMatch[1].length;
        const title = headingMatch[2].toLowerCase().replace(/[-_]/g, " ");

        if (capturing && level <= captureLevel) {
          // Hit a heading at same or higher level, stop capturing
          break;
        }

        if (title.includes(normalizedId) || normalizedId.includes(title)) {
          capturing = true;
          captureLevel = level;
          capturedLines = [line];
          continue;
        }
      }

      if (capturing) {
        capturedLines.push(line);
      }
    }

    if (capturedLines.length > 0) {
      sections.push(capturedLines.join("\n"));
    }
  }

  return sections.join("\n\n---\n\n");
}
