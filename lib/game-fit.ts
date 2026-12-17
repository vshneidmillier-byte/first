import type { CSSProperties } from "react"

/** A game card as wide as the window allows, but never so wide that its
 *  canvas (width / height = ratio) pushes the buttons off the screen.
 *  `chrome` is the height of everything in the card that is not the canvas. */
export const fitCard = (ratio: number, chrome = 265): CSSProperties => ({
  width: "100%",
  maxWidth: `max(20rem, calc((100svh - ${chrome}px) * ${ratio}))`,
})
