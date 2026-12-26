import { BookOpen, BriefcaseBusiness, Dumbbell, MoonStar, Sprout } from 'lucide-react'

const icons = {
  learning: BookOpen,
  fitness: Dumbbell,
  sleep: MoonStar,
  work: BriefcaseBusiness,
}

export function DomainIcon({ id, size = 22 }: { id: string; size?: number }) {
  const Icon = icons[id as keyof typeof icons] ?? Sprout
  return <Icon size={size} strokeWidth={1.8} aria-hidden="true" />
}
