import { auth } from "@/auth"
import { SidebarTrigger } from "@/components/ui/sidebar"
import { Separator } from "@/components/ui/separator"
import { LogoutButton } from "@/components/auth/LogoutButton"
import { ThemeToggle } from "@/components/theme-toggle"

const DashBoardHeader = async () => {
  const session = await auth()

  const fullName = session?.user?.name?.trim() || ""
  const firstName = fullName.split(/\s+/)[0]

  return (
    <header className="sticky top-0 z-20 flex min-h-16 items-center justify-between gap-3 border-b border-border/80 bg-background/95 px-3 backdrop-blur supports-[backdrop-filter]:bg-background/85 sm:px-5 lg:px-6">
      <div className="flex min-w-0 items-center gap-3 sm:gap-4">
        <SidebarTrigger />

        <Separator orientation="vertical" className="hidden h-8 sm:block" />

        <div className="min-w-0">
          <h2 className="truncate text-sm font-semibold tracking-tight sm:text-base">
            Welcome back{firstName ? `, ${firstName}` : ""}
          </h2>

          <p className="hidden text-xs text-muted-foreground sm:block sm:text-sm">
            Ace-Schools · School Management System
          </p>
        </div>
      </div>

      <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
        <ThemeToggle />
        <LogoutButton />
      </div>
    </header>
  )
}

export default DashBoardHeader
