"use client"

import Link from "next/link"
import { useEffect } from "react"
import { usePathname } from "next/navigation"
import type { Role } from "@/lib/generated/prisma/client"
import { useSidebar } from "@/components/ui/sidebar"
import {
  RiDashboardLine,
  RiSchoolLine,
  RiGroupLine,
  RiBook2Line,
  RiFileList3Line,
  RiQuestionLine,
  RiBarChartLine,
  RiSettings4Line,
  RiGraduationCapLine,
} from "@remixicon/react"

import {
  Sidebar,
  SidebarContent,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
} from "@/components/ui/sidebar"

type AppSidebarProps = {
  role: Role
  schoolName?: string
}

type MenuItem = {
  title: string
  url: string
  icon: React.ElementType
  roles: Role[]
}

const allRoles: Role[] = [
  "SUPER_ADMIN",
  "SCHOOL_ADMIN",
  "TEACHER",
  "STUDENT",
  "PARENT",
]

const overviewItems: MenuItem[] = [
  {
    title: "Dashboard",
    url: "/dashboard",
    icon: RiDashboardLine,
    roles: allRoles,
  },
]

const platformItems: MenuItem[] = [
  {
    title: "Schools",
    url: "/dashboard/schools",
    icon: RiSchoolLine,
    roles: ["SUPER_ADMIN"],
  },
]

const schoolManagementItems: MenuItem[] = [
  {
    title: "School Profile",
    url: "/dashboard/school-profile",
    icon: RiSchoolLine,
    roles: ["SCHOOL_ADMIN"],
  },
  {
    title: "Classes",
    url: "/dashboard/classes",
    icon: RiBook2Line,
    roles: ["SCHOOL_ADMIN"],
  },
  {
    title: "Students",
    url: "/dashboard/students",
    icon: RiGroupLine,
    roles: ["SCHOOL_ADMIN"],
  },
  {
    title: "Subjects",
    url: "/dashboard/subjects",
    icon: RiBook2Line,
    roles: ["SCHOOL_ADMIN"],
  },
  {
    title: "Teachers",
    url: "/dashboard/teachers",
    icon: RiGroupLine,
    roles: ["SCHOOL_ADMIN"],
  },
  {
    title: "Teacher Assignments",
    url: "/dashboard/teacher-assignments",
    icon: RiGraduationCapLine,
    roles: ["SCHOOL_ADMIN"],
  },
]

const academicSetupItems: MenuItem[] = [
  {
    title: "Academic Sessions",
    url: "/dashboard/academic-setup",
    icon: RiSettings4Line,
    roles: ["SCHOOL_ADMIN"],
  },
  {
    title: "Assessment Setup",
    url: "/dashboard/assessment-components",
    icon: RiFileList3Line,
    roles: ["SCHOOL_ADMIN"],
  },
  {
    title: "Grading Scale",
    url: "/dashboard/grading",
    icon: RiBarChartLine,
    roles: ["SCHOOL_ADMIN"],
  },
]

const examinationItems: MenuItem[] = [
  {
    title: "Question Bank",
    url: "/dashboard/questions",
    icon: RiQuestionLine,
    roles: ["SCHOOL_ADMIN", "TEACHER"],
  },
  {
    title: "Exams",
    url: "/dashboard/exams",
    icon: RiFileList3Line,
    roles: ["SCHOOL_ADMIN", "TEACHER"],
  },
  {
    title: "Results",
    url: "/dashboard/results",
    icon: RiBarChartLine,
    roles: ["SCHOOL_ADMIN", "TEACHER"],
  },
  {
    title: "Score Entry",
    url: "/dashboard/results/score-entry",
    icon: RiBook2Line,
    roles: ["SCHOOL_ADMIN", "TEACHER"],
  },
]

export function AppSidebar({ role, schoolName }: AppSidebarProps) {
  const pathname = usePathname()
  const { state, isMobile, setOpenMobile } = useSidebar()

  useEffect(() => {
    if (isMobile) setOpenMobile(false)
  }, [pathname, isMobile, setOpenMobile])

  function renderItems(items: MenuItem[]) {
    return items
      .filter((item) => item.roles.includes(role))
      .map((item) => (
        <SidebarMenuItem key={item.url}>
          <SidebarMenuButton
            render={<Link href={item.url} />}
            isActive={
              pathname === item.url ||
              (item.url !== "/dashboard" && pathname.startsWith(`${item.url}/`))
            }
            tooltip={item.title}
          >
            <item.icon className="size-5" />
            <span>{item.title}</span>
          </SidebarMenuButton>
        </SidebarMenuItem>
      ))
  }

  function renderGroup(label: string, items: MenuItem[]) {
    if (!items.some((item) => item.roles.includes(role))) return null

    return (
      <SidebarGroup>
        <SidebarGroupLabel>{label}</SidebarGroupLabel>
        <SidebarGroupContent>
          <SidebarMenu>{renderItems(items)}</SidebarMenu>
        </SidebarGroupContent>
      </SidebarGroup>
    )
  }

  return (
    <Sidebar collapsible="icon">
      <SidebarHeader className="flex items-center justify-center p-4">
        {state === "collapsed" ? (
          <RiGraduationCapLine className="size-7 text-primary" />
        ) : (
          <div className="flex items-center gap-3">
            <RiGraduationCapLine className="size-7 shrink-0 text-primary" />
            <div className="min-w-0">
              <h2 className="my-1 truncate leading-none font-bold">
                {schoolName || "Ace-Schools"}
              </h2>
              <p className="text-xs text-muted-foreground">
                {role.replaceAll("_", " ")}
              </p>
            </div>
          </div>
        )}
      </SidebarHeader>

      <SidebarContent>
        {renderGroup("OVERVIEW", overviewItems)}
        {renderGroup("PLATFORM", platformItems)}
        {renderGroup("SCHOOL MANAGEMENT", schoolManagementItems)}
        {renderGroup("ACADEMIC SETUP", academicSetupItems)}
        {renderGroup("EXAMINATIONS & RESULTS", examinationItems)}
      </SidebarContent>
    </Sidebar>
  )
}
