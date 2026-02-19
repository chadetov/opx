import chalk from "chalk";
import ora, { type Ora } from "ora";

const PREFIX = chalk.bold.cyan("[opx]");

export const log = {
  info(msg: string) {
    console.log(`${PREFIX} ${msg}`);
  },

  success(msg: string) {
    console.log(`${PREFIX} ${chalk.green("✔")} ${msg}`);
  },

  warn(msg: string) {
    console.log(`${PREFIX} ${chalk.yellow("⚠")} ${msg}`);
  },

  error(msg: string) {
    console.error(`${PREFIX} ${chalk.red("✖")} ${msg}`);
  },

  step(step: number, total: number, msg: string) {
    console.log(`${PREFIX} ${chalk.dim(`[${step}/${total}]`)} ${msg}`);
  },

  task(taskId: string, msg: string) {
    console.log(`${PREFIX} ${chalk.magenta(taskId)} ${msg}`);
  },

  dim(msg: string) {
    console.log(`${PREFIX} ${chalk.dim(msg)}`);
  },

  blank() {
    console.log();
  },

  header(title: string) {
    console.log();
    console.log(`${PREFIX} ${chalk.bold.underline(title)}`);
    console.log();
  },

  table(rows: [string, string][]) {
    const maxKey = Math.max(...rows.map(([k]) => k.length));
    for (const [key, value] of rows) {
      console.log(`${PREFIX}   ${chalk.dim(key.padEnd(maxKey))}  ${value}`);
    }
  },

  progress(completed: number, total: number, label: string) {
    const pct = total > 0 ? Math.round((completed / total) * 100) : 0;
    const filled = Math.round(pct / 5);
    const bar = chalk.green("█".repeat(filled)) + chalk.dim("░".repeat(20 - filled));
    console.log(`${PREFIX} ${bar} ${pct}% ${chalk.dim(label)}`);
  },
};

export function spinner(text: string): Ora {
  return ora({ text: `${text}`, prefixText: PREFIX }).start();
}
