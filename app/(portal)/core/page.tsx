import { CoreRounds } from "@/components/core-rounds"
import { PageTitle } from "@/components/page-title"

export default function CorePage() {
  return (
    <>
      <PageTitle title="Core">
        The aggregator. It keeps the game catalogue, issues launch tokens,
        forwards wallet calls to the operator and records every round.
      </PageTitle>
      <CoreRounds />
    </>
  )
}
