export function formatNumber(num: number): string {
  return num.toLocaleString();
}

export function formatSize(sizeInGB: number): string {
  if (!Number.isFinite(sizeInGB)) return '—';
  if (sizeInGB < 1) {
    return `${Math.max(1, Math.round(sizeInGB * 1024))} MB`;
  }
  if (sizeInGB >= 100) {
    return `${sizeInGB.toFixed(0)} GB`;
  }
  return `${sizeInGB.toFixed(1)} GB`;
}
