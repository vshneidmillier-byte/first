import { describe, expect, it } from "vitest"

import { STRIP, evaluate, exactRtp, gridAt } from "./math"

describe("slot math", () => {
  it("has an RTP of about 96%", () => {
    expect(exactRtp()).toBeCloseTo(0.95875, 5)
  })

  it("pays three sevens on a line", () => {
    const seven = STRIP.indexOf("seven")
    const { wins, totalWin } = evaluate(gridAt([seven, seven, seven]), 500)
    expect(wins.some((w) => w.line === 0 && w.symbol === "seven")).toBe(true)
    expect(totalWin).toBeGreaterThanOrEqual(265 * 100)
  })

  it("pays nothing without a line", () => {
    expect(evaluate(gridAt([0, 0, 1]), 100).totalWin).toBe(0)
  })
})
