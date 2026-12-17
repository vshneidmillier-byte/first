import { PageTitle } from "@/components/page-title"
import { ProviderGames } from "@/components/provider-games"

export default function ProviderPage() {
  return (
    <>
      <PageTitle title="Provider">
        The game studio. It owns the games (client and server), draws every
        result and sends the bet and the win to the core.
      </PageTitle>
      <ProviderGames />
    </>
  )
}
