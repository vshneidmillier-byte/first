import { OperatorsList } from "@/components/operators-list"
import { PageTitle } from "@/components/page-title"

export default function OperatorsPage() {
  return (
    <>
      <PageTitle title="Operators">
        The casinos. Each owns its players&apos; money and launches games
        through the same core.
      </PageTitle>
      <OperatorsList />
    </>
  )
}
