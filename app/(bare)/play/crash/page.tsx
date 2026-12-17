import { CrashGame } from "@/components/crash-game"

// The crash game's client, opened by a launch URL inside the operator's iframe.
export default async function CrashPlayPage({
  searchParams,
}: {
  searchParams: Promise<{ token?: string }>
}) {
  const { token } = await searchParams
  return (
    <div className="flex min-h-svh items-center justify-center p-4">
      <CrashGame token={token} />
    </div>
  )
}
