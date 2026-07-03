import type { ProvenzaCase } from "../types";

export function caseField(item: ProvenzaCase, key: string) {
  const payloadValue = item.validated_payload?.[key] ?? item.extracted_payload?.[key];
  const directValue = (item as unknown as Record<string, unknown>)[key];
  return String(payloadValue ?? directValue ?? "");
}
