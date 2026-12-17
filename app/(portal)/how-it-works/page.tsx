import {
  CoinsIcon,
  CopyCheckIcon,
  KeyRoundIcon,
  RepeatIcon,
  SignatureIcon,
  Undo2Icon,
} from "lucide-react"

import { ComponentMap } from "@/components/docs/component-map"
import {
  SequenceDiagram,
  type Step,
} from "@/components/docs/sequence-diagram"
import { PageTitle } from "@/components/page-title"
import { Badge } from "@/components/ui/badge"
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"

const CATALOGUE: Step[] = [
  { from: "Lobby", to: "Operator", label: "which games?" },
  { from: "Operator", to: "Core", label: "games" },
  { from: "Core", to: "Provider", label: "games" },
  { from: "Provider", to: "Core", label: "Fruit Slot, RTP, bets, launch URL", reply: true },
  { note: "catalogue saved", at: "Core" },
  { from: "Core", to: "Operator", label: "catalogue (game + provider)", reply: true },
  { from: "Operator", to: "Lobby", label: "one Play button per game", reply: true },
]

const LAUNCH: Step[] = [
  { from: "Lobby", to: "Operator", label: "play" },
  { from: "Operator", to: "Core", label: "launch (player, game)" },
  { note: "game in the catalogue?", at: "Core" },
  { from: "Core", to: "Operator", label: "launch URL + token", reply: true },
  { from: "Operator", to: "Lobby", label: "launch URL", reply: true },
  { from: "Lobby", to: "Game", label: "opens /play?token=… in an iframe" },
  { from: "Game", to: "Provider", label: "session (token)" },
  { from: "Provider", to: "Core", label: "exchange token" },
  { note: "token used up", at: "Core" },
  { from: "Core", to: "Operator", label: "balance" },
  { from: "Operator", to: "Core", label: "1000.00", reply: true },
  { from: "Core", to: "Provider", label: "session + balance", reply: true },
  { from: "Provider", to: "Game", label: "session + balance", reply: true },
]

const ROUND: Step[] = [
  { from: "Game", to: "Provider", label: "spin (bet 1.00)" },
  { from: "Provider", to: "Core", label: "bet 1.00" },
  { from: "Core", to: "Operator", label: "bet 1.00" },
  { note: "balance − 1.00", at: "Operator" },
  { from: "Operator", to: "Core", label: "ok, balance", reply: true },
  { from: "Core", to: "Provider", label: "ok, balance", reply: true },
  { note: "draw the result (RNG)", at: "Provider" },
  { from: "Provider", to: "Core", label: "win 5.00, round finished" },
  { from: "Core", to: "Operator", label: "win 5.00" },
  { note: "balance + 5.00", at: "Operator" },
  { from: "Operator", to: "Core", label: "ok, balance", reply: true },
  { note: "round closed", at: "Core" },
  { from: "Core", to: "Provider", label: "ok, balance", reply: true },
  { from: "Provider", to: "Game", label: "grid, wins, balance", reply: true },
]

const FAILURE: Step[] = [
  { from: "Game", to: "Provider", label: "spin (bet 1.00)" },
  { from: "Provider", to: "Core", label: "bet 1.00" },
  { from: "Core", to: "Operator", label: "bet 1.00" },
  { note: "down, or too slow", at: "Operator", error: true },
  { from: "Operator", to: "Core", label: "503 / no answer", reply: true, error: true },
  { from: "Core", to: "Provider", label: "error, retryable", reply: true, error: true },
  { note: "was the bet taken? unknown", at: "Provider" },
  { from: "Provider", to: "Core", label: "rollback (names the bet)" },
  { from: "Core", to: "Operator", label: "rollback" },
  { note: "money back if it was taken", at: "Operator" },
  { from: "Provider", to: "Game", label: "WALLET_UNAVAILABLE", reply: true, error: true },
]

const RULES = [
  { icon: CopyCheckIcon, title: "Idempotent", text: "Same transaction id twice → first answer, no money moved." },
  { icon: SignatureIcon, title: "Signed", text: "HMAC-SHA256 of the body, one secret per hop." },
  { icon: CoinsIcon, title: "Integer money", text: "Minor units + currency. No floats." },
  { icon: Undo2Icon, title: "Rollback by reference", text: "Names the bet. Works even if the bet never arrived." },
  { icon: RepeatIcon, title: "A win is never undone", text: "The same win is repeated until the wallet takes it." },
  { icon: KeyRoundIcon, title: "One-time launch token", text: "Traded once for a session, then dead." },
]

const CALLS = ["balance", "bet", "win", "rollback"]

function Section({
  title,
  description,
  children,
}: {
  title: string
  description: string
  children: React.ReactNode
}) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>{title}</CardTitle>
        <CardDescription>{description}</CardDescription>
      </CardHeader>
      <CardContent>{children}</CardContent>
    </Card>
  )
}

export default function HowItWorksPage() {
  return (
    <>
      <PageTitle title="How it works">
        Five parts, one wallet protocol. Solid arrows are requests, dashed
        arrows are answers.
      </PageTitle>

      <Section
        title="The parts"
        description="Who calls whom. The game never talks to the wallet; the provider never talks to the operator. The operator runs two casinos: each has its own players, and its own secret with the core."
      >
        <ComponentMap />
      </Section>

      <Section
        title="0 · Catalogue"
        description="A game belongs to its provider. The core collects every provider's list; the lobby is built from it."
      >
        <SequenceDiagram
          actors={["Provider", "Core", "Operator", "Lobby"]}
          steps={CATALOGUE}
        />
      </Section>

      <Section
        title="1 · Launch"
        description="The operator buys a one-time token from the core; the game trades it for a session."
      >
        <SequenceDiagram
          actors={["Game", "Provider", "Core", "Operator", "Lobby"]}
          steps={LAUNCH}
        />
      </Section>

      <Section
        title="2 · A round"
        description="Money is taken before anything is drawn. Every round ends with a win call, even for 0."
      >
        <SequenceDiagram
          actors={["Game", "Provider", "Core", "Operator"]}
          steps={ROUND}
        />
      </Section>

      <Section
        title="3 · When the operator does not answer"
        description="No clear answer to a bet means the provider cannot know if it was taken, so it undoes it."
      >
        <SequenceDiagram
          actors={["Game", "Provider", "Core", "Operator"]}
          steps={FAILURE}
        />
      </Section>

      <Section
        title="Wallet protocol v1"
        description="The same four calls on both hops: provider → core and core → operator."
      >
        <div className="flex flex-col gap-4">
          <div className="flex flex-wrap gap-2">
            {CALLS.map((call) => (
              <Badge key={call} variant="secondary" className="font-mono">
                {call}
              </Badge>
            ))}
          </div>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {RULES.map((rule) => (
              <div key={rule.title} className="flex gap-3 rounded-lg border p-3">
                <rule.icon className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
                <div className="flex flex-col gap-0.5">
                  <span className="text-sm font-medium">{rule.title}</span>
                  <span className="text-xs text-muted-foreground">
                    {rule.text}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>
      </Section>

      <Section
        title="Where it runs today"
        description="One Next.js process. The three modules only meet over HTTP, so each can become its own service."
      >
        <div className="rounded-xl border border-dashed p-4">
          <div className="mb-3 text-xs text-muted-foreground">
            NEXT.JS · one process, one container
          </div>
          <div className="grid gap-3 md:grid-cols-4">
            <div className="rounded-lg border bg-card p-3">
              <div className="text-sm font-medium">Portal UI</div>
              <div className="font-mono text-xs text-muted-foreground">
                / · /play
              </div>
            </div>
            {["provider", "core", "operator"].map((name) => (
              <div key={name} className="rounded-lg border bg-card p-3">
                <div className="text-sm font-medium capitalize">{name}</div>
                <div className="font-mono text-xs text-muted-foreground">
                  /api/{name}
                  {name === "operator" ? "/<casino>" : ""}
                </div>
              </div>
            ))}
          </div>
          <div className="mt-3 rounded-lg border bg-muted p-3 text-center font-mono text-xs text-muted-foreground">
            SQLite · data/portal.db
          </div>
        </div>
      </Section>
    </>
  )
}
