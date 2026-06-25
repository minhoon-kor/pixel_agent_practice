const COLORS = ['\x1b[36m', '\x1b[35m', '\x1b[33m', '\x1b[32m', '\x1b[34m'];
const RESET = '\x1b[0m';

export function logInfo(message: string): void {
  console.log(`\x1b[90m${new Date().toLocaleTimeString()}\x1b[0m ${message}`);
}

export function logAgent(index: number, message: string): void {
  const color = COLORS[index % COLORS.length] ?? '';
  console.log(`${color}${message}${RESET}`);
}

export function logWarn(message: string): void {
  console.warn(`\x1b[33m${message}${RESET}`);
}

export function logError(message: string): void {
  console.error(`\x1b[31m${message}${RESET}`);
}
