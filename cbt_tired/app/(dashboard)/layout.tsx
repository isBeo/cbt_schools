import { redirect } from "next/navigation"
import { auth } from "@/auth"
import { prisma } from "@/lib/prisma"
import { AppSidebar } from "@/components/App_sideBar"
import DashBoardHeader from "@/components/DashBoardHeader"
import { SidebarInset, SidebarProvider } from "@/components/ui/sidebar"
import QueryProvider from "@/components/providers/query-provider"

export default async function DashboardLayout({
  children,
}: {
  children: React.ReactNode
}) {
  const session = await auth()

  if (!session?.user) {
    redirect("/login")
  }

  const { role, schoolId } = session.user

  if (!role) {
    redirect("/login")
  }

  const school = schoolId
    ? await prisma.school.findUnique({
        where: { id: schoolId },
        select: { name: true },
      })
    : null

  return (
    <QueryProvider>
      <SidebarProvider>
        <AppSidebar role={role} schoolName={school?.name ?? undefined} />

        <SidebarInset>
          <DashBoardHeader />

          <main
            id="main-content"
            tabIndex={-1}
            className="min-w-0 flex-1 bg-background px-3 py-5 outline-none sm:px-5 lg:px-7 lg:py-7"
          >
            <div className="mx-auto w-full max-w-[1600px]">{children}</div>
          </main>
        </SidebarInset>
      </SidebarProvider>
    </QueryProvider>
  )
}
