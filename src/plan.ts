/** Twelve equal steps: three tooth surfaces in each of four quadrants. */
export function getStage(elapsedMs: number, durationMinutes: number): number {
  return Math.max(0, Math.min(11, Math.floor(elapsedMs / (durationMinutes * 60_000 / 12))));
}

/** Show the remaining partial second until it has fully elapsed. */
export function formatTime(milliseconds: number): string {
  const seconds = Math.max(0, Math.ceil(milliseconds / 1000));
  return `${Math.floor(seconds / 60).toString().padStart(2, '0')}:${(seconds % 60).toString().padStart(2, '0')}`;
}
