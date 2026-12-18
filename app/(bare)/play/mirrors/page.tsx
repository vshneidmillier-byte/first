import { MirrorsGame } from "@/components/mirrors-game"

export default async function MirrorsPage({
  searchParams,
}: {
  searchParams: Promise<{ token?: string }>
}) {
  const { token } = await searchParams
  return (
    <div className="flex min-h-svh items-center justify-center p-4">
      <MirrorsGame token={token} />
    </div>
  )
}
