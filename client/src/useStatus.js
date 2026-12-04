import { useEffect, useState } from "react";

export function useStatus() {
  const [data, setData] = useState({ loading: true });

  useEffect(() => {
    let alive = true;
    Promise.all([
      fetch("/api/health").then((r) => r.json()),
      fetch("/api/settings/status").then((r) => r.json()),
      fetch("/api/usage").then((r) => r.json())
    ])
      .then(([health, settings, usage]) => {
        if (alive) setData({ loading: false, health, settings, usage });
      })
      .catch(() => {
        if (alive) setData({ loading: false, health: { ok: false, database: "disconnected" } });
      });
    return () => { alive = false; };
  }, []);

  return data;
}
