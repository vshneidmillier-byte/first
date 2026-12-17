import { cn } from "@/lib/utils"

export type Step =
  | {
      from: string
      to: string
      label: string
      /** an answer travelling back */
      reply?: boolean
      error?: boolean
    }
  | { note: string; at: string; error?: boolean }

const COL = 190
const TOP = 56
const ROW = 38
const HEAD = 9

/** A sequence diagram drawn as SVG, coloured by the theme. */
export function SequenceDiagram({
  actors,
  steps,
}: {
  actors: string[]
  steps: Step[]
}) {
  const width = actors.length * COL
  const height = TOP + steps.length * ROW + 24
  const x = (actor: string) => actors.indexOf(actor) * COL + COL / 2

  return (
    <div className="overflow-x-auto">
      <svg
        viewBox={`0 0 ${width} ${height}`}
        style={{ minWidth: width * 0.8, maxWidth: width * 1.15 }}
        className="w-full font-sans"
        role="img"
      >
        {actors.map((actor) => (
          <g key={actor}>
            <line
              x1={x(actor)}
              x2={x(actor)}
              y1={40}
              y2={height - 8}
              className="stroke-border"
              strokeDasharray="4 4"
            />
            <rect
              x={x(actor) - 62}
              y={6}
              width={124}
              height={34}
              rx={8}
              className="fill-card stroke-border"
            />
            <text
              x={x(actor)}
              y={28}
              textAnchor="middle"
              className="fill-foreground text-[13px] font-medium"
            >
              {actor}
            </text>
          </g>
        ))}

        {steps.map((step, index) => {
          const y = TOP + index * ROW + 22
          if ("note" in step) {
            const w = step.note.length * 6.6 + 24
            return (
              <g key={index}>
                <rect
                  x={x(step.at) - w / 2}
                  y={y - 17}
                  width={w}
                  height={24}
                  rx={12}
                  className={cn(
                    "fill-muted stroke-border",
                    step.error && "stroke-destructive"
                  )}
                />
                <text
                  x={x(step.at)}
                  y={y - 1}
                  textAnchor="middle"
                  className={cn(
                    "fill-foreground text-[11px]",
                    step.error && "fill-destructive"
                  )}
                >
                  {step.note}
                </text>
              </g>
            )
          }

          const x1 = x(step.from)
          const x2 = x(step.to)
          const dir = x2 > x1 ? 1 : -1
          const tone = step.error
            ? "stroke-destructive fill-destructive"
            : step.reply
              ? "stroke-muted-foreground fill-muted-foreground"
              : "stroke-foreground fill-foreground"
          return (
            <g key={index} className={tone}>
              <line
                x1={x1}
                x2={x2 - dir * HEAD}
                y1={y}
                y2={y}
                strokeWidth={1.5}
                strokeDasharray={step.reply ? "5 4" : undefined}
              />
              <polygon
                points={`${x2},${y} ${x2 - dir * HEAD},${y - 4.5} ${x2 - dir * HEAD},${y + 4.5}`}
                stroke="none"
              />
              <text
                x={(x1 + x2) / 2}
                y={y - 7}
                textAnchor="middle"
                stroke="none"
                className="text-[11.5px]"
              >
                {step.label}
              </text>
            </g>
          )
        })}
      </svg>
    </div>
  )
}
