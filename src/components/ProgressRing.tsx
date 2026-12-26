export function ProgressRing({ value, size = 168, dark = false }: { value: number; size?: number; dark?: boolean }) {
  const radius = 44
  const circumference = 2 * Math.PI * radius
  const offset = circumference - (Math.min(value, 100) / 100) * circumference
  return (
    <div className="progress-ring" style={{ width: size, height: size }} role="img" aria-label={`目标完成度 ${value}%`}>
      <svg viewBox="0 0 104 104" width={size} height={size} aria-hidden="true">
        <circle className={dark ? 'ring-track ring-track-dark' : 'ring-track'} cx="52" cy="52" r={radius} fill="none" strokeWidth="5" />
        <circle
          className="ring-value" cx="52" cy="52" r={radius} fill="none" strokeWidth="5" strokeLinecap="round"
          strokeDasharray={circumference} strokeDashoffset={offset} transform="rotate(-90 52 52)"
        />
      </svg>
      <div className="ring-label"><strong>{value}</strong><span>%</span></div>
    </div>
  )
}
