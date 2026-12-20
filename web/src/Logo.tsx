const HEIGHTS = [10, 18, 26, 16, 22, 12]

export default function Logo() {
  return (
    <svg className="logo-mark" viewBox="0 0 44 32" aria-hidden="true">
      {HEIGHTS.map((h, i) => (
        <rect
          key={i}
          className="lbar"
          style={{ animationDelay: `${i * 0.12}s` }}
          x={2 + i * 5.5}
          y={16 - h / 2}
          width="3.2"
          height={h}
          rx="1.6"
        />
      ))}
      <path className="lplay" d="M36 8 L44 16 L36 24 Z" />
    </svg>
  )
}