"use client"

import type { Casino } from "@/lib/contracts/wallet"
import { usePoll } from "@/hooks/use-poll"
import { PlainCasino } from "@/components/casinos/plain-casino"
import { SteampunkCasino } from "@/components/casinos/steampunk-casino"
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyTitle,
} from "@/components/ui/empty"

/** One casino's page: the operator says which look it has. */
export function CasinoLobby({ operatorId }: { operatorId: string }) {
  const [casino] = usePoll<Casino | { error: unknown }>(
    `/api/operator/${operatorId}`,
    60_000
  )
  if (!casino) return null
  if ("error" in casino)
    return (
      <Empty>
        <EmptyHeader>
          <EmptyTitle>Unknown casino</EmptyTitle>
          <EmptyDescription>
            The operator has no casino called {operatorId}.
          </EmptyDescription>
        </EmptyHeader>
      </Empty>
    )
  return casino.theme === "steampunk" ? (
    <SteampunkCasino casino={casino} />
  ) : (
    <PlainCasino casino={casino} />
  )
}
