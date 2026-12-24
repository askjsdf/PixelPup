import { need } from "./db";
export function text(v: unknown, limit = 120, required = true) {
  const x = typeof v === "string" ? v.normalize("NFC").trim() : "";
  need(
    (!required || x) && [...x].length <= limit && !/[\x00-\x08\x0b\x0c\x0e-\x1f]/.test(x),
    "Check the highlighted details and length.",
  );
  return x;
}
