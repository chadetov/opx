# Task Manager CLI

## Overview

A simple command-line task manager that lets users create, list, complete, and delete tasks. Data is persisted to a local JSON file.

## Tech Stack

- Node.js
- TypeScript
- Commander.js (CLI framework)
- chalk (terminal colors)

## Features

### Create Task
Users can create a task with a title and optional description:
```
tasks add "Buy groceries" --desc "Milk, eggs, bread"
```

### List Tasks
Users can list all tasks, with filtering options:
```
tasks list
tasks list --status done
tasks list --status pending
```

### Complete Task
Users can mark a task as complete by its ID:
```
tasks done 3
```

### Delete Task
Users can delete a task by its ID:
```
tasks delete 3
```

## Data Model

Each task has:
- `id` — auto-incrementing integer
- `title` — string
- `description` — optional string
- `status` — "pending" | "done"
- `createdAt` — ISO date string
- `completedAt` — optional ISO date string

Tasks are stored in `~/.tasks.json`.

## Conventions

- Use strict TypeScript
- Use ESM modules
- Include proper error handling for file I/O
- Show colored output: green for done tasks, yellow for pending
