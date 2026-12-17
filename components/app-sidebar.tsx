"use client"

import Link from "next/link"
import { usePathname } from "next/navigation"
import { BookOpenIcon, LayoutDashboardIcon, SpadeIcon } from "lucide-react"

import type { Casino } from "@/lib/contracts/wallet"
import { usePoll } from "@/hooks/use-poll"
import { apps, casinoIcon } from "@/lib/apps"
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarRail,
} from "@/components/ui/sidebar"

export function AppSidebar() {
  const pathname = usePathname()
  const [casinos] = usePoll<Casino[]>("/api/operator", 60_000)

  return (
    <Sidebar collapsible="icon">
      <SidebarHeader>
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton size="lg" asChild>
              <Link href="/">
                <div className="flex aspect-square size-8 items-center justify-center rounded-lg bg-primary text-primary-foreground">
                  <SpadeIcon />
                </div>
                <div className="grid flex-1 text-left leading-tight">
                  <span className="truncate font-medium">Hackathon</span>
                  <span className="truncate text-xs text-muted-foreground">
                    Portal
                  </span>
                </div>
              </Link>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarHeader>
      <SidebarContent>
        <SidebarGroup>
          <SidebarGroupContent>
            <SidebarMenu>
              <SidebarMenuItem>
                <SidebarMenuButton
                  asChild
                  isActive={pathname === "/"}
                  tooltip="Overview"
                >
                  <Link href="/">
                    <LayoutDashboardIcon />
                    <span>Overview</span>
                  </Link>
                </SidebarMenuButton>
              </SidebarMenuItem>
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>
        <SidebarGroup>
          <SidebarGroupLabel asChild>
            <Link href="/operators">Operators</Link>
          </SidebarGroupLabel>
          <SidebarGroupContent>
            <SidebarMenu>
              {(casinos ?? []).map((casino) => {
                const Icon = casinoIcon(casino.theme)
                return (
                  <SidebarMenuItem key={casino.id}>
                    <SidebarMenuButton
                      asChild
                      isActive={pathname === `/operators/${casino.id}`}
                      tooltip={casino.name}
                    >
                      <Link href={`/operators/${casino.id}`}>
                        <Icon />
                        <span>{casino.name}</span>
                      </Link>
                    </SidebarMenuButton>
                  </SidebarMenuItem>
                )
              })}
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>
        <SidebarGroup>
          <SidebarGroupLabel>Apps</SidebarGroupLabel>
          <SidebarGroupContent>
            <SidebarMenu>
              {apps.filter((app) => app.slug !== "operators").map((app) => (
                <SidebarMenuItem key={app.slug}>
                  <SidebarMenuButton
                    asChild
                    isActive={pathname.startsWith(`/${app.slug}`)}
                    tooltip={app.name}
                  >
                    <Link href={`/${app.slug}`}>
                      <app.icon />
                      <span>{app.name}</span>
                    </Link>
                  </SidebarMenuButton>
                </SidebarMenuItem>
              ))}
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>
      </SidebarContent>
      <SidebarFooter>
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton
              asChild
              isActive={pathname === "/how-it-works"}
              tooltip="How it works"
            >
              <Link href="/how-it-works">
                <BookOpenIcon />
                <span>How it works</span>
              </Link>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarFooter>
      <SidebarRail />
    </Sidebar>
  )
}
