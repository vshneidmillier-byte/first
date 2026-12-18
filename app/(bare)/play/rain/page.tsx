import { RainGame } from "@/components/rain-game"

export default async function RainPage({
  searchParams,
}: {
  searchParams: Promise<{ token?: string }>
}) {
  const { token } = await searchParams
  return (
    <div className="flex min-h-svh items-center justify-center p-4">
      <RainGame token={token} />
    </div>
  )
}
