import { DogsGame } from "@/components/dogs-game"

export default async function DogsPage({
  searchParams,
}: {
  searchParams: Promise<{ token?: string }>
}) {
  const { token } = await searchParams
  return (
    <div className="flex min-h-svh items-center justify-center p-4">
      <DogsGame token={token} />
    </div>
  )
}
