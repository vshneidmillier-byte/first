import {
  ActivityIcon,
  CogIcon,
  DicesIcon,
  FlaskConicalIcon,
  LandmarkIcon,
  NetworkIcon,
  type LucideIcon,
} from "lucide-react"

export type PortalApp = {
  slug: string
  name: string
  role: string
  description: string
  icon: LucideIcon
  status: "live" | "live"
}

export const apps: PortalApp[] = [
  {
    slug: "operators",
    name: "Operators",
    role: "Casinos",
    description:
      "Two casinos on one core: a plain test casino and a steampunk one. Each has its own lobby, players and wallet.",
    icon: LandmarkIcon,
    status: "live",
  },
  {
    slug: "provider",
    name: "Provider",
    role: "Game studio",
    description:
      "Owns the games: the PixiJS client, RNG and paytable. Sends bets and wins to the core.",
    icon: DicesIcon,
    status: "live",
  },
  {
    slug: "core",
    name: "Core",
    role: "Aggregator",
    description:
      "Connects providers to operators: game catalogue, launch URLs, wallet calls, round history.",
    icon: NetworkIcon,
    status: "live",
  },
  {
    slug: "flow",
    name: "Money flow",
    role: "Live view",
    description:
      "Every request between game, provider, core and operator as it happens, with fault switches.",
    icon: ActivityIcon,
    status: "live",
  },
]

export function findApp(slug: string) {
  return apps.find((app) => app.slug === slug)
}

/** The sidebar and list icon of a casino, by its look. */
export const casinoIcon = (theme: string): LucideIcon =>
  theme === "steampunk" ? CogIcon : FlaskConicalIcon
