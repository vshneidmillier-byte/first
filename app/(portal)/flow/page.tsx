import { FlowLog } from "@/components/flow-log"
import { PageTitle } from "@/components/page-title"

export default function FlowPage() {
  return (
    <>
      <PageTitle title="Money flow">
        Every request between browser, provider, core and operator, as it
        happens.
      </PageTitle>
      <FlowLog />
    </>
  )
}
