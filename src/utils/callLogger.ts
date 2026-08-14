/** Console log nhất quán cho toàn bộ vòng đời cuộc gọi WebRTC. */
type LogDetails = Record<string, unknown>;

function prefix(scope: string): string {
  return `[Call][${new Date().toISOString()}][${scope}]`;
}

export const callLogger = {
  info(scope: string, message: string, details?: LogDetails): void {
    console.info(prefix(scope), message, details ?? "");
  },
  warn(scope: string, message: string, details?: LogDetails): void {
    console.warn(prefix(scope), message, details ?? "");
  },
  error(scope: string, message: string, error?: unknown): void {
    console.error(prefix(scope), message, error ?? "");
  },
};
