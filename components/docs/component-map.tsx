const W = 170
const H = 74

const BOXES = [
  { id: "game", x: 20, y: 40, title: "Game", sub: "the provider's client · PixiJS" },
  { id: "provider", x: 250, y: 40, title: "Provider", sub: "owns the games · RNG" },
  { id: "core", x: 480, y: 40, title: "Core", sub: "catalogue · routing · rounds" },
  { id: "operator", x: 710, y: 40, title: "Operator", sub: "2 casinos · each owns its money" },
  { id: "lobby", x: 710, y: 210, title: "Lobby", sub: "one page per casino" },
]

const STORES = [
  { x: 250, text: "sessions" },
  { x: 480, text: "games · sessions · rounds" },
  { x: 710, text: "players · transactions, per casino" },
]

function Arrow({
  x1,
  x2,
  y,
  label,
  below,
}: {
  x1: number
  x2: number
  y: number
  label: string
  below?: boolean
}) {
  const dir = x2 > x1 ? 1 : -1
  return (
    <g className="fill-foreground stroke-foreground">
      <line x1={x1} x2={x2 - dir * 9} y1={y} y2={y} strokeWidth={1.5} />
      <polygon
        points={`${x2},${y} ${x2 - dir * 9},${y - 4.5} ${x2 - dir * 9},${y + 4.5}`}
        stroke="none"
      />
      <text
        x={(x1 + x2) / 2}
        y={below ? y + 15 : y - 7}
        textAnchor="middle"
        stroke="none"
        className="text-[11px]"
      >
        {label}
      </text>
    </g>
  )
}

/** The five parts and who calls whom. */
export function ComponentMap() {
  return (
    <div className="overflow-x-auto">
      <svg
        viewBox="0 0 900 300"
        style={{ minWidth: 720, maxWidth: 1040 }}
        className="w-full font-sans"
        role="img"
      >
        <text x={20} y={22} className="fill-muted-foreground text-[11px]">
          BROWSER
        </text>
        <text x={250} y={22} className="fill-muted-foreground text-[11px]">
          SERVER · signed HTTP between modules
        </text>

        {BOXES.map((box) => (
          <g key={box.id}>
            <rect
              x={box.x}
              y={box.y}
              width={W}
              height={H}
              rx={12}
              className="fill-card stroke-border"
              strokeWidth={1.5}
            />
            <text
              x={box.x + W / 2}
              y={box.y + 32}
              textAnchor="middle"
              className="fill-foreground text-[15px] font-semibold"
            >
              {box.title}
            </text>
            <text
              x={box.x + W / 2}
              y={box.y + 52}
              textAnchor="middle"
              className="fill-muted-foreground text-[11px]"
            >
              {box.sub}
            </text>
          </g>
        ))}

        {STORES.map((store) => (
          <g key={store.x}>
            <rect
              x={store.x + 10}
              y={128}
              width={W - 20}
              height={22}
              rx={11}
              className="fill-muted stroke-border"
            />
            <text
              x={store.x + W / 2}
              y={143}
              textAnchor="middle"
              className="fill-muted-foreground text-[10.5px]"
            >
              {store.text}
            </text>
          </g>
        ))}
        <text x={250} y={170} className="fill-muted-foreground text-[11px]">
          SQLITE · each module keeps its own data
        </text>

        <Arrow x1={190} x2={250} y={77} label="spin" />
        <Arrow x1={420} x2={480} y={64} label="bet · win" />
        <Arrow x1={650} x2={710} y={64} label="bet · win" />
        <Arrow x1={710} x2={650} y={92} label="launch" below />

        {/* lobby -> operator */}
        <g className="fill-foreground stroke-foreground">
          <line x1={795} x2={795} y1={210} y2={123} strokeWidth={1.5} />
          <polygon points="795,114 790.5,123 799.5,123" stroke="none" />
          <text x={805} y={186} stroke="none" className="text-[11px]">
            play
          </text>
        </g>

        {/* lobby opens the game */}
        <g className="fill-muted-foreground stroke-muted-foreground">
          <path
            d="M710 247 H105 V123"
            fill="none"
            strokeWidth={1.5}
            strokeDasharray="5 4"
          />
          <polygon points="105,114 100.5,123 109.5,123" stroke="none" />
          <text x={400} y={265} textAnchor="middle" stroke="none" className="text-[11px]">
            opens the game in an iframe: launch URL + one-time token
          </text>
        </g>
      </svg>
    </div>
  )
}
