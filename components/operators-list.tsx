"use client"

import Link from "next/link"
import { ArrowRightIcon } from "lucide-react"

import type { Casino } from "@/lib/contracts/wallet"
import { usePoll } from "@/hooks/use-poll"
import { casinoIcon } from "@/lib/apps"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"

export function OperatorsList() {
  const [casinos] = usePoll<Casino[]>("/api/operator", 60_000)
  return (
    <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
      {(casinos ?? []).map((casino) => {
        const Icon = casinoIcon(casino.theme)
        return (
          <Card key={casino.id}>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Icon className="size-4 text-muted-foreground" />
                {casino.name}
              </CardTitle>
              <CardDescription className="font-mono text-xs">
                /api/operator/{casino.id}
              </CardDescription>
              <CardAction>
                <Badge variant="secondary">{casino.theme}</Badge>
              </CardAction>
            </CardHeader>
            <CardContent className="flex-1 text-sm text-muted-foreground">
              {casino.tagline}
            </CardContent>
            <CardFooter>
              <Button asChild variant="outline" size="sm">
                <Link href={`/operators/${casino.id}`}>
                  Open
                  <ArrowRightIcon data-icon="inline-end" />
                </Link>
              </Button>
            </CardFooter>
          </Card>
        )
      })}
    </div>
  )
}
