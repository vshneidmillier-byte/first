import { Press_Start_2P } from "next/font/google"

import { DuckGame } from "@/components/duck-game"

// A pixel font for the text inside the canvas (SIL Open Font License).
const pixelFont = Press_Start_2P({ weight: "400", subsets: ["latin"] })

// The duck crash game's client, opened by a launch URL inside a casino's iframe.
export default async function DuckPlayPage({
  searchParams,
}: {
  searchParams: Promise<{ token?: string }>
}) {
  const { token } = await searchParams
  return (
    <div className="flex min-h-svh items-center justify-center p-4">
      <DuckGame token={token} font={pixelFont.style.fontFamily} />
    </div>
  )
}
