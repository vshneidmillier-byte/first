"use client"

import * as React from "react"

/** Load a JSON endpoint now and again every `ms`. */
export function usePoll<T>(url: string, ms = 1500) {
  const [data, setData] = React.useState<T | null>(null)
  const [version, setVersion] = React.useState(0)

  React.useEffect(() => {
    let active = true
    const load = () =>
      fetch(url)
        .then((res) => res.json())
        .then((body: T) => active && setData(body))
        .catch(() => undefined)
    load()
    const timer = window.setInterval(load, ms)
    return () => {
      active = false
      window.clearInterval(timer)
    }
  }, [url, ms, version])

  const refresh = React.useCallback(() => setVersion((v) => v + 1), [])
  return [data, refresh] as const
}
