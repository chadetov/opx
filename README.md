<p align="center">
  <h1 align="center">opx</h1>
  <p align="center">
    <strong>Give it a PRD. Get back a project. Go touch grass.</strong>
  </p>
  <p align="center">
    Autonomous project delivery engine that drives Claude Code through structured task graphs.<br/>
    One command turns a product spec into a working codebase — no babysitting required.
  </p>
</p>

<p align="center">
  <a href="#quickstart">Quickstart</a> &bull;
  <a href="#how-it-works">How It Works</a> &bull;
  <a href="#commands">Commands</a> &bull;
  <a href="#why-opx">Why opx</a>
</p>

---

## The Problem

Claude Code is incredible — but it has a 200k token context window. Your PRD + codebase doesn't fit. So you end up:

1. Pasting one section at a time
2. Manually checking if each step worked
3. Copy-pasting error messages back
4. Losing context between sessions
5. Babysitting the entire process for hours

**You become the orchestrator.** That's the computer's job.

## The Solution

```
opx init my-app.md
opx plan
opx run
```

That's it. Walk away. Come back to a working project.

opx reads your PRD once, breaks it into a dependency-ordered task graph, then drives Claude Code through each task with surgically curated context. Each task gets its own fresh Claude session with only the information it needs — no context pollution, no token overflow.

## Quickstart

### Prerequisites

- [Node.js](https://nodejs.org) >= 18
- [Claude Code CLI](https://docs.anthropic.com/en/docs/claude-code) installed and authenticated

### Install

```bash
git clone https://github.com/your-username/opx.git
cd opx
npm install
npm link
```

### Run

```bash
# 1. Point opx at your PRD
opx init my-app-spec.md --output-dir ./my-app

# 2. Generate the task plan (review/edit .opx/plan.yaml if you want)
opx plan

# 3. Execute autonomously
opx run
```

Or try it with the included example PRD:

```bash
opx init templates/example-prd.md --output-dir /tmp/demo
opx plan
opx run
```

## How It Works

```
 You write a PRD
       |
       v
 ┌─────────────┐     ┌─────────────┐     ┌─────────────┐
 │   opx plan   │────>│   opx run   │────>│  opx status  │
 │              │     │              │     │              │
 │  PRD ──>     │     │  For each    │     │  Progress    │
 │  YAML task   │     │  task:       │     │  Cost        │
 │  graph       │     │              │     │  Errors      │
 └──────────────┘     │  1. Curate   │     └──────────────┘
                      │     context  │
                      │  2. claude -p│
                      │  3. Validate │
                      │  4. Next     │
                      └──────────────┘
```

### The Key Insight: Context Curation

Instead of cramming 200k tokens into one session, opx feeds each Claude Code invocation **only** what it needs:

| What gets included | Why |
|---|---|
| Task-specific instructions | Focused, actionable prompt |
| Relevant PRD section | Only the section this task implements |
| File list to read/modify | No codebase-wide confusion |
| Project state summary | What's done, what's coming |
| Tech stack & conventions | Consistency across tasks |

Each task runs in a **fresh Claude Code process** — no context bleed from previous work.

### Self-Healing Execution

When a task fails validation (build error, test failure, lint issue), opx doesn't just give up:

1. Captures the error output
2. Sends it back to Claude with the original task context
3. Retries up to 3 times with increasing error context
4. Pauses gracefully if it can't self-recover

### Checkpoint & Resume

Every completed task is persisted to `.opx/state.json`. Kill the process at any point:

```bash
# Interrupted? Just resume.
opx resume
```

It picks up exactly where it left off.

## Commands

### `opx init <prd-file>`

Initialize a project from a PRD (markdown file).

```bash
opx init spec.md                     # Output in current directory
opx init spec.md --output-dir ./app  # Output in ./app
```

### `opx plan`

Analyze the PRD and generate a structured YAML task graph.

```bash
opx plan               # Uses default model (sonnet)
opx plan --model opus  # Use opus for more complex analysis
```

The plan is saved to `.opx/plan.yaml` — you can review and edit it before running.

### `opx run`

Execute the plan autonomously.

```bash
opx run                           # Run everything
opx run --phase phase-1           # Run only one phase
opx run --budget 5                # Stop after $5 spent
opx run --model opus              # Use opus for execution
opx run --max-turns 30            # Limit turns per task
```

### `opx status`

Check progress, costs, and any failures.

```bash
opx status
```

```
[opx] Project Status

[opx]   Status      running
[opx]   Completed   8
[opx]   Failed      0
[opx]   Pending     4

[opx] ████████████████░░░░ 67% 8/12 tasks completed

[opx] Total estimated cost: ~$1.84
```

### `opx resume`

Resume from the last checkpoint after an interruption.

```bash
opx resume
opx resume --model opus  # Switch model on resume
```

### `opx modernize`

Special mode: analyze an existing codebase and create a migration plan.

```bash
opx modernize ./legacy-app --tech "Next.js 15, TypeScript, Tailwind"
opx run  # Execute the migration
```

## Plan File Format

opx generates a human-readable YAML plan at `.opx/plan.yaml`:

```yaml
project:
  name: "My SaaS App"
  tech_stack: [Next.js 15, TypeScript, Tailwind, Prisma]
  conventions:
    - Use App Router with Server Components
    - Use Zod for validation

phases:
  - id: phase-1
    name: "Project Foundation"
    tasks:
      - id: task-1-1
        name: "Initialize Next.js with TypeScript"
        prompt: |
          Create a new Next.js 15 project with TypeScript and Tailwind...
        dependencies: []
        validation:
          commands: ["npm run build"]
        context:
          files: ["package.json", "tsconfig.json"]

      - id: task-1-2
        name: "Set up Prisma schema"
        dependencies: ["task-1-1"]
        ...
```

You have full control — edit tasks, reorder phases, tweak prompts, add validation commands.

## Why opx

| Without opx | With opx |
|---|---|
| Manually paste PRD sections into Claude | One command, walk away |
| Lose context between sessions | Fresh context per task, no pollution |
| Hit token limits on large projects | Tasks are sized to fit the context window |
| Manually verify each step | Automatic build/test/lint validation |
| Start over after interruptions | Resume from any checkpoint |
| Hope Claude follows conventions | Conventions injected into every task |
| No cost visibility | Real-time cost tracking |

### What Makes This Different

- **Not a wrapper** — opx is an orchestrator. It plans, curates, executes, validates, and recovers.
- **Not an agent framework** — no custom LLM chains. It drives Claude Code directly via `claude -p`.
- **Not opinionated about your stack** — works with any tech, any framework, any language. You write the PRD, opx figures out the execution.
- **Fully transparent** — every plan is a YAML file you can read, edit, and version control. Every task execution is a standard Claude Code session.

## Project Structure

```
opx/
├── bin/opx.ts                  # CLI entry point
├── src/
│   ├── cli.ts                  # Command definitions
│   ├── types.ts                # TypeScript interfaces
│   ├── logger.ts               # Terminal output & spinners
│   ├── prompts.ts              # Prompt templates
│   └── core/
│       ├── planner.ts          # PRD → task graph
│       ├── executor.ts         # Task → claude -p execution
│       ├── validator.ts        # Build/test/lint checks
│       ├── context-curator.ts  # Focused prompt builder
│       └── state.ts            # Persistence & progress
└── templates/
    └── example-prd.md          # Example PRD to try
```

## Configuration

Default settings (overridable via CLI flags):

| Setting | Default | Flag |
|---|---|---|
| Execution model | `sonnet` | `--model` |
| Planning model | `sonnet` | `--model` (on `opx plan`) |
| Max retries per task | 3 | — |
| Max turns per task | 50 | `--max-turns` |
| Budget limit | $20 | `--budget` |

## Contributing

PRs welcome. This project is itself a great test case for opx — try writing a PRD for a new feature and letting opx build it.

## License

Apache 2.0
