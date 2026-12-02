/** 1234 → 1.2K, 1234567 → 1.23M */
export function compact(n: number): { value: string; unit: string } {
  const v = Number.isFinite(n) ? Math.max(0, n) : 0;
  if (v >= 1e9) return { value: (v / 1e9).toFixed(2), unit: "B" };
  if (v >= 1e6) return { value: (v / 1e6).toFixed(2), unit: "M" };
  if (v >= 1e4) return { value: (v / 1e3).toFixed(1), unit: "K" };
  return { value: Math.round(v).toLocaleString(), unit: "" };
}

export function full(n: number): string {
  return Math.round(Number.isFinite(n) ? n : 0).toLocaleString();
}

export function clock(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}
