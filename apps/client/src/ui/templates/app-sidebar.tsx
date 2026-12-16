import * as React from "react"
import { useTranslation } from "react-i18next"
import {
  Box,
  LayoutDashboard,
  Package,
  ShoppingCart,
  Users,
  Settings,
  User,
  Users2,
  Github,
  Calculator,
  ShoppingBag,
  Image,
  FileText,
  Cpu,
  ClipboardList,
  Layers,
} from "lucide-react"
import { Link, useLocation } from "react-router-dom"
import { FilamentifyLogo } from "@/components/filamentify-logo"
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarRail,
} from "@/ui/controls/sidebar"

export function AppSidebar({ ...props }: React.ComponentProps<typeof Sidebar>) {
  const { t } = useTranslation()
  const location = useLocation()

  const navFarm = [
    { title: t("nav.dashboard"), url: "/admin/dashboard", icon: LayoutDashboard },
    { title: t("nav.machines"), url: "/admin/machines", icon: Cpu },
    { title: t("nav.orders"), url: "/admin/orders", icon: ShoppingCart },
    { title: t("nav.stats"), url: "/admin/stats", icon: Calculator },
  ]

  const navCatalog = [
    { title: t("nav.filament"), url: "/admin/filament", icon: Box },
    { title: t("nav.models"), url: "/admin/models", icon: Package },
    { title: t("nav.materials"), url: "/admin/materials", icon: Layers },
    { title: t("nav.products"), url: "/admin/products", icon: ShoppingBag },
  ]

  const navSecondary = [
    { title: t("nav.customers"), url: "/admin/customers", icon: Users },
    { title: t("nav.posts"), url: "/admin/posts", icon: FileText },
    { title: t("nav.media"), url: "/admin/media", icon: Image },
    { title: t("nav.forms"), url: "/admin/forms", icon: ClipboardList },
    { title: t("nav.users"), url: "/admin/members", icon: Users2 },
    { title: t("nav.account"), url: "/admin/account", icon: User },
    { title: t("nav.settings"), url: "/admin/settings", icon: Settings },
  ]

  return (
    <Sidebar variant="inset" {...props}>
      <SidebarHeader>
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton size="lg" asChild>
              <Link to="/admin/dashboard">
                <FilamentifyLogo className="size-8 shrink-0" />
                <div className="grid flex-1 text-left text-sm leading-tight">
                  <span className="font-semibold">Filamentify</span>
                  <span className="text-xs text-muted-foreground font-mono">v2.0 · Print Farm OS</span>
                </div>
              </Link>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarHeader>
      <SidebarContent>
        <div className="px-2 py-2">
          <div className="text-[10px] uppercase text-muted-foreground font-semibold mb-2 px-2">
            Print Farm
          </div>
          <SidebarMenu>
            {navFarm.map((item) => (
              <SidebarMenuItem key={item.url}>
                <SidebarMenuButton asChild tooltip={item.title} isActive={location.pathname === item.url}>
                  <Link to={item.url}>
                    <item.icon />
                    <span>{item.title}</span>
                  </Link>
                </SidebarMenuButton>
              </SidebarMenuItem>
            ))}
          </SidebarMenu>
        </div>

        <div className="px-2 py-2">
          <div className="text-[10px] uppercase text-muted-foreground font-semibold mb-2 px-2">
            Catalog &amp; Stock
          </div>
          <SidebarMenu>
            {navCatalog.map((item) => (
              <SidebarMenuItem key={item.url}>
                <SidebarMenuButton asChild tooltip={item.title} isActive={location.pathname === item.url}>
                  <Link to={item.url}>
                    <item.icon />
                    <span>{item.title}</span>
                  </Link>
                </SidebarMenuButton>
              </SidebarMenuItem>
            ))}
          </SidebarMenu>
        </div>

        <div className="mt-auto px-2 py-2">
          <div className="text-[10px] uppercase text-muted-foreground font-semibold mb-2 px-2">
            Workspace
          </div>
          <SidebarMenu>
            {navSecondary.map((item) => (
              <SidebarMenuItem key={item.url}>
                <SidebarMenuButton asChild tooltip={item.title} isActive={location.pathname === item.url}>
                  <Link to={item.url}>
                    <item.icon />
                    <span>{item.title}</span>
                  </Link>
                </SidebarMenuButton>
              </SidebarMenuItem>
            ))}
          </SidebarMenu>
        </div>
      </SidebarContent>
      <SidebarFooter>
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton asChild>
              <a href="https://github.com/beydah/filamentify" target="_blank" rel="noreferrer">
                <Github className="size-4" />
                <span>beydah/filamentify</span>
              </a>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarFooter>
      <SidebarRail />
    </Sidebar>
  )
}
