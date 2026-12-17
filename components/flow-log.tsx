"use client"

import * as React from "react"
import { ArrowRightIcon, Trash2Icon } from "lucide-react"

import type { Casino, FlowEvent, OperatorFault } from "@/lib/contracts/wallet"
import { usePoll } from "@/hooks/use-poll"
import { time } from "@/lib/format"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"

function summary(event: FlowEvent) {
  const request = (event.request ?? {}) as Record<string, unknown>
  const response = (event.response ?? {}) as Record<string, unknown>
  const error = response.error as { code?: string } | undefined
  const parts: string[] = []
  if (typeof request.amount === "number") parts.push(`amount ${(request.amount / 100).toFixed(2)}`)
  if (typeof request.bet === "number") parts.push(`bet ${(request.bet / 100).toFixed(2)}`)
  if (typeof response.totalWin === "number") parts.push(`win ${(response.totalWin / 100).toFixed(2)}`)
  if (typeof response.balance === "number") parts.push(`balance ${(response.balance / 100).toFixed(2)}`)
  if (response.duplicate === true) parts.push("duplicate")
  if (error?.code) parts.push(error.code)
  return parts.join(" · ")
}

/** Up / down for one casino. */
function FaultSwitch({ casino }: { casino: Casino }) {
  const url = `/api/operator/${casino.id}/fault`
  const [state, refresh] = usePoll<{ fault: OperatorFault }>(url, 5000)

  async function setFault(fault: string) {
    if (!fault) return
    await fetch(url, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ fault }),
    })
    refresh()
  }

  return (
    <div className="flex items-center justify-between gap-4">
      <span className="text-sm font-medium">{casino.name}</span>
      <ToggleGroup
        type="single"
        variant="outline"
        size="sm"
        value={state?.fault ?? "none"}
        onValueChange={setFault}
        data-testid={`fault-${casino.id}`}
      >
        <ToggleGroupItem value="none">Up</ToggleGroupItem>
        <ToggleGroupItem value="down">Down</ToggleGroupItem>
      </ToggleGroup>
    </div>
  )
}

export function FlowLog() {
  const [events, refresh] = usePoll<FlowEvent[]>("/api/flow/events", 1000)
  const [casinos] = usePoll<Casino[]>("/api/operator", 60_000)
  const [open, setOpen] = React.useState<number | null>(null)

  async function clear() {
    await fetch("/api/flow/events", { method: "DELETE" })
    refresh()
  }

  const list = [...(events ?? [])].reverse()

  return (
    <>
      <Card>
        <CardHeader>
          <CardTitle>Fault switches</CardTitle>
          <CardDescription>
            With a casino down, the provider gets no answer to a bet and rolls
            it back. The other casino keeps working.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex max-w-md flex-col gap-3">
          {(casinos ?? []).map((casino) => (
            <FaultSwitch key={casino.id} casino={casino} />
          ))}
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>Requests</CardTitle>
          <CardDescription>
            Newest first. Click a row for the request and the response.
          </CardDescription>
          <CardAction>
            <Button variant="outline" size="sm" onClick={clear}>
              <Trash2Icon data-icon="inline-start" />
              Clear
            </Button>
          </CardAction>
        </CardHeader>
        <CardContent>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Time</TableHead>
                <TableHead>Hop</TableHead>
                <TableHead>Call</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="text-right">ms</TableHead>
                <TableHead>Summary</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {list.map((event) => (
                <React.Fragment key={event.id}>
                  <TableRow
                    className="cursor-pointer"
                    onClick={() => setOpen(open === event.id ? null : event.id)}
                  >
                    <TableCell className="font-mono text-xs">{time(event.at)}</TableCell>
                    <TableCell>
                      <span className="flex items-center gap-1">
                        <Badge variant="outline">{event.from}</Badge>
                        <ArrowRightIcon className="size-3 text-muted-foreground" />
                        <Badge variant="secondary">{event.to}</Badge>
                      </span>
                    </TableCell>
                    <TableCell className="font-mono text-xs">{event.path}</TableCell>
                    <TableCell>
                      <Badge
                        variant={
                          event.status >= 200 && event.status < 300
                            ? "outline"
                            : "destructive"
                        }
                      >
                        {event.status || "no answer"}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-right font-mono text-xs">{event.ms}</TableCell>
                    <TableCell className="text-xs text-muted-foreground">
                      {summary(event)}
                    </TableCell>
                  </TableRow>
                  {open === event.id ? (
                    <TableRow>
                      <TableCell colSpan={6}>
                        <pre className="max-h-80 overflow-auto rounded-md bg-muted p-3 font-mono text-xs whitespace-pre-wrap">
                          {JSON.stringify(
                            { request: event.request, response: event.response },
                            null,
                            2
                          )}
                        </pre>
                      </TableCell>
                    </TableRow>
                  ) : null}
                </React.Fragment>
              ))}
              {events?.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={6} className="text-center text-muted-foreground">
                    Nothing yet. Play a round in one of the casinos.
                  </TableCell>
                </TableRow>
              ) : null}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
    </>
  )
}
