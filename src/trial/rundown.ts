// Bound memory by the number of playing + scheduled phrases, not the length of a script.
export const MAX_SCRIPT = 20000;
export const LOOKAHEAD = 3;
export function* rundown(lines: string[], repeat: boolean) {
  if (!lines.length) return;
  for (let round = 1; round === 1 || repeat; round++) {
    for (let i = 0; i < lines.length; i++) yield { text: lines[i], index: i + 1, count: lines.length, round };
  }
}
export type Progress = { text: string; index: number; count: number; round: number };
export function pauseBetween(text: string, next: number) {
  if (next === 1) return 0.38;
  return /[。！？!?；;]$/.test(text) ? 0.125 : /[，,、：:]$/.test(text) ? 0.025 : 0;
}
export function transferDraft(text: string, destination: "live" | "create") {
  if (!text.trim() || text.length > MAX_SCRIPT) throw new Error("请先填写 1 至 20,000 字口播稿");
  sessionStorage.setItem("yizo-transfer-" + destination, text);
  location.assign("/" + destination);
}
export function transferredDraft(destination: "live" | "create") {
  try {
    const key = "yizo-transfer-" + destination;
    const text = sessionStorage.getItem(key);
    if (text && text.length <= MAX_SCRIPT) {
      sessionStorage.removeItem(key);
      return text;
    }
  } catch {}
  return "";
}
