import { SlotGame } from "@/components/slot-game"

// The page a launch URL points at. No portal chrome: it runs inside the
// operator's iframe, like a real game.
export default async function PlayPage({
  searchParams,
}: {
  searchParams: Promise<{ token?: string }>
}) {
  const { token } = await searchParams
  return (
    <div className="flex min-h-svh items-center justify-center p-4">
      <SlotGame token={token} />
    </div>
  )
}
