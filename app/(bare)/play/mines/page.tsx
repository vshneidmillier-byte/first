import { Press_Start_2P } from "next/font/google"

import { MinesGame } from "@/components/mines-game"

// A pixel font for the text inside the canvas (SIL Open Font License).
const pixelFont = Press_Start_2P({ weight: "400", subsets: ["latin"] })

// The Mines game's client, opened by a launch URL inside a casino's iframe.
export default async function MinesPlayPage({
  searchParams,
}: {
  searchParams: Promise<{ token?: string }>
}) {
  const { token } = await searchParams
  return (
    <div className="flex min-h-svh items-center justify-center p-4">
      <MinesGame token={token} font={pixelFont.style.fontFamily} />
    </div>
  )
}
