import { CasinoLobby } from "@/components/casino-lobby"

export default async function CasinoPage({
  params,
}: {
  params: Promise<{ id: string }>
}) {
  const { id } = await params
  return <CasinoLobby operatorId={id} />
}
