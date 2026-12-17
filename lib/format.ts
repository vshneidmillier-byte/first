import type { SymbolId } from "@/lib/contracts/provider"

export const money = (minor: number, currency = "") =>
  `${(minor / 100).toFixed(2)}${currency ? ` ${currency}` : ""}`

export const time = (iso: string) => new Date(iso).toLocaleTimeString("en-GB")

export const GLYPH: Record<SymbolId, string> = {
  cherry: "🍒",
  lemon: "🍋",
  bell: "🔔",
  bar: "BAR",
  seven: "7",
}
