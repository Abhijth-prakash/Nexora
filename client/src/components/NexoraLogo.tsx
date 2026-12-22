export default function NexoraLogo({ className = "h-7", light = false }: {
  className?: string
  light?: boolean
}) {
  return (
    <img
      src={light ? "/nexora.svg#light" : "/nexora.svg"}
      alt="Nexora"
      width={164}
      height={40}
      className={`inline-block w-auto max-w-full align-middle ${className}`}
    />
  )
}
