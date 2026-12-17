import Link from "next/link"
import { ArrowRightIcon } from "lucide-react"

import { apps } from "@/lib/apps"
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

export default function Page() {
  return (
    <>
      <div className="flex flex-col gap-1">
        <h1 className="text-2xl font-semibold tracking-tight">Overview</h1>
        <p className="text-sm text-muted-foreground">
          One card per app. A round goes game → provider → core → operator; the game belongs to the provider.
        </p>
      </div>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {apps.map((app) => (
          <Card key={app.slug}>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <app.icon className="size-4 text-muted-foreground" />
                {app.name}
              </CardTitle>
              <CardDescription>{app.role}</CardDescription>
              <CardAction>
                <Badge variant={app.status === "live" ? "default" : "secondary"}>
                  {app.status === "live" ? "Live" : "Planned"}
                </Badge>
              </CardAction>
            </CardHeader>
            <CardContent className="flex-1 text-sm text-muted-foreground">
              {app.description}
            </CardContent>
            <CardFooter>
              <Button asChild variant="outline" size="sm">
                <Link href={`/${app.slug}`}>
                  Open
                  <ArrowRightIcon data-icon="inline-end" />
                </Link>
              </Button>
            </CardFooter>
          </Card>
        ))}
      </div>
    </>
  )
}
