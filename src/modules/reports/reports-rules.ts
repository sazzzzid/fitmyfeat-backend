export function retention(total: number, left: number) {
  const retained = total - left;
  return {
    total,
    retained,
    left,
    retentionPercent: total === 0 ? 0 : Math.round((retained * 100) / total),
  };
}
