"use client"

import { useRef } from "react"
import {
  BarChart3,
  BookCheck,
  BookOpen,
  ClipboardList,
  GraduationCap,
  School,
  UserCheck,
  Users,
  ChevronLeft,
  ChevronRight,
} from "lucide-react"
import type { LucideIcon } from "lucide-react"
import { StatCard } from "./StatCard"

const statIcons: Record<string, LucideIcon> = {
  School,
  Users,
  GraduationCap,
  BookOpen,
  ClipboardList,
  BarChart3,
  UserCheck,
  BookCheck,
}

type StatItem = {
  title: string
  value: number
  icon: string
  description?: string
}

type Props = {
  stats: StatItem[]
}

export function DashboardStatsCarousel({ stats }: Props) {
  const trackRef = useRef<HTMLDivElement>(null)

  function move(direction: -1 | 1) {
    const track = trackRef.current
    if (!track) return

    const firstCard = track.querySelector<HTMLElement>("[data-stat-card]")
    const cardWidth =
      firstCard?.getBoundingClientRect().width ?? track.clientWidth * 0.8

    track.scrollBy({
      left: direction * (cardWidth + 20),
      behavior: "smooth",
    })
  }

  return (
    <section aria-label="Dashboard statistics" className="w-full min-w-0">
      <div className="mb-3 flex items-center justify-end gap-2">
        <button
          type="button"
          onClick={() => move(-1)}
          aria-label="Scroll to previous statistics"
          className="inline-flex h-9 w-9 items-center justify-center rounded-full border bg-background text-foreground shadow-sm transition-colors hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
        >
          <ChevronLeft className="h-4 w-4" />
        </button>
        <button
          type="button"
          onClick={() => move(1)}
          aria-label="Scroll to next statistics"
          className="inline-flex h-9 w-9 items-center justify-center rounded-full border bg-background text-foreground shadow-sm transition-colors hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
        >
          <ChevronRight className="h-4 w-4" />
        </button>
      </div>

      <div
        ref={trackRef}
        className="flex snap-x snap-mandatory [scrollbar-width:none] gap-5 overflow-x-auto overscroll-x-contain scroll-smooth pb-3 [&::-webkit-scrollbar]:hidden"
      >
        {stats.map((stat) => (
          <div
            key={stat.title}
            data-stat-card
            className="w-[82%] min-w-0 shrink-0 snap-start sm:w-[46%] lg:w-[31%] xl:w-[24%]"
          >
            <StatCard
              title={stat.title}
              value={stat.value}
              icon={statIcons[stat.icon] ?? BarChart3}
              description={stat.description}
            />
          </div>
        ))}
      </div>
    </section>
  )
}
