type SkeletonProps = {
  variant?: "block" | "text" | "image" | "circle"
  width?: string | number
  height?: string | number
  radius?: string | number
  className?: string
}

const shapes = {
  block: "rounded-lg",
  text: "h-3 rounded-md",
  image: "aspect-square w-full rounded-xl",
  circle: "aspect-square rounded-full",
}

export function Skeleton({ variant = "block", width, height, radius, className = "" }: SkeletonProps) {
  return <div aria-hidden="true" className={`bg-slate-200/75 motion-safe:animate-pulse ${shapes[variant]} ${className}`}
    style={{ width, height, borderRadius: radius }} />
}
