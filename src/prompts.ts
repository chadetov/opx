import type { Plan, Task, ProjectState } from "./types.js";

/**
 * Prompt sent to Claude to analyze a PRD and produce a structured YAML plan.
 */
export function buildPlanningPrompt(prdContent: string): string {
  return `You are an expert software architect. Analyze the following PRD (Product Requirements Document) and produce a structured YAML task plan.

## Instructions

1. Read the PRD carefully and understand every feature, requirement, and constraint.
2. Break the work into sequential phases. Each phase groups related tasks.
3. Within each phase, break work into small, focused tasks. Each task should be completable by a single Claude Code session within ~50 turns.
4. Order tasks so dependencies are respected — a task's dependencies must all be in earlier positions.
5. For each task, specify validation commands (build, test, lint) to verify correctness.
6. For each task, specify which PRD sections are relevant and which files it will touch.

## Rules for Good Tasks

- Each task should do ONE thing well (e.g., "Set up database schema" not "Set up database and auth and API")
- Tasks should be 5-30 minutes of work for Claude Code
- Include setup/config tasks first (project init, dependencies, config files)
- Include validation commands that actually verify the task worked
- If no test framework exists yet, use "npm run build" or similar as validation
- Be specific in prompts — tell Claude exactly what to create, which patterns to follow

## Output Format

Output ONLY valid YAML matching this structure (no markdown fences, no explanation before or after):

project:
  name: "<project name>"
  description: "<one-line description>"
  tech_stack:
    - <technology>
  conventions:
    - <convention>

phases:
  - id: phase-1
    name: "<Phase Name>"
    description: "<what this phase accomplishes>"
    tasks:
      - id: task-1-1
        name: "<Task Name>"
        prompt: |
          <Detailed instructions for Claude Code. Be specific about:
          - What files to create/modify
          - What packages to install
          - What patterns to follow
          - Expected behavior>
        dependencies: []
        validation:
          commands:
            - "<command to verify task>"
        context:
          prd_sections:
            - "<section-id>"
          files:
            - "<file path>"

## PRD

${prdContent}`;
}

/**
 * Builds the curated prompt for a single task execution.
 */
export function buildTaskPrompt(
  task: Task,
  plan: Plan,
  state: ProjectState,
  prdContent: string,
  relevantPrdSections: string,
): string {
  const completedList = state.completedTasks.length > 0
    ? state.completedTasks.map((id) => `  - ${id} ✔`).join("\n")
    : "  (none yet)";

  const techStack = plan.project.tech_stack.join(", ");
  const conventions = plan.project.conventions.map((c) => `- ${c}`).join("\n");

  return `You are working on the project "${plan.project.name}": ${plan.project.description}

## Tech Stack
${techStack}

## Conventions
${conventions}

## Project State
Completed tasks:
${completedList}

Current task: ${task.id} — ${task.name}

## Relevant Context from PRD
${relevantPrdSections || "(No specific PRD section — use the task instructions below)"}

## Your Task

${task.prompt}

## Files You May Need to Read or Modify
${task.context.files.length > 0 ? task.context.files.map((f) => `- ${f}`).join("\n") : "(Use your judgment based on the task description)"}

## Important
- Work in the directory: ${state.outputDir}
- Follow the conventions listed above
- Do not modify files unrelated to this task
- When done, make sure the code compiles/builds successfully
- Do NOT commit changes — opx handles version control`;
}

/**
 * Prompt for the modernize/analyze phase.
 */
export function buildAnalyzePrompt(sourceDir: string, targetTech: string): string {
  return `You are an expert software architect analyzing an existing codebase for modernization.

## Instructions

1. Explore the codebase at: ${sourceDir}
2. Map out all features, routes, data models, API endpoints, and key functionality
3. Understand the current tech stack, patterns, and architecture
4. Create a comprehensive modernization plan to migrate to: ${targetTech}

## Output Format

Output ONLY valid YAML matching this structure (no markdown fences):

project:
  name: "<project name>"
  description: "Modernization of <source> to ${targetTech}"
  tech_stack:
    - <new technology>
  conventions:
    - <convention for new stack>

phases:
  - id: phase-1
    name: "Analysis & Setup"
    description: "Set up new project structure alongside existing code"
    tasks:
      - id: task-1-1
        name: "<task>"
        prompt: |
          <detailed instructions>
        dependencies: []
        validation:
          commands:
            - "<verification command>"
        context:
          prd_sections: []
          files:
            - "<relevant source files>"

## Modernization Guidelines
- Preserve ALL existing functionality
- Create the new project structure first, then migrate feature by feature
- Include data migration tasks if schemas change
- Include validation tasks to compare old vs new behavior
- Keep the old code intact until each feature is verified in the new stack`;
}

/**
 * Builds a retry prompt when a task fails validation.
 */
export function buildRetryPrompt(
  task: Task,
  originalPrompt: string,
  errorOutput: string,
  attempt: number,
): string {
  return `${originalPrompt}

## Previous Attempt Failed (Attempt ${attempt})

The previous attempt at this task failed validation. Here is the error output:

\`\`\`
${errorOutput}
\`\`\`

Please fix the issues and complete the task successfully. Focus on the specific errors shown above.`;
}
