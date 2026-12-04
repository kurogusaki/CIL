function writeEvent(res, event) {
  if (!res.writableEnded) res.write(`data: ${JSON.stringify(event)}\n\n`);
}

export function createProjectEventHub() {
  const latest = new Map();
  const listeners = new Map();

  return {
    publish(projectId, event) {
      latest.set(projectId, event);
      for (const listener of listeners.get(projectId) || []) {
        writeEvent(listener, event);
      }
    },

    subscribe(projectId, req, res, initialEvent) {
      res.status(200);
      res.set({
        "Content-Type": "text/event-stream",
        "Cache-Control": "no-cache, no-transform",
        Connection: "keep-alive",
        "X-Accel-Buffering": "no"
      });
      res.flushHeaders();

      const current = latest.get(projectId) || initialEvent;
      writeEvent(res, current || { phase: "connected", message: "Pip is ready." });

      const projectListeners = listeners.get(projectId) || new Set();
      projectListeners.add(res);
      listeners.set(projectId, projectListeners);

      const close = () => {
        projectListeners.delete(res);
        if (projectListeners.size === 0) listeners.delete(projectId);
      };
      req.on("close", close);
      return close;
    }
  };
}

export function sendSseStream(req, res) {
  res.status(200);
  res.set({
    "Content-Type": "text/event-stream",
    "Cache-Control": "no-cache",
    Connection: "keep-alive"
  });
  res.flushHeaders();
  res.write(`data: ${JSON.stringify({ phase: "idle", message: "Pip is ready." })}\n\n`);
  req.on("close", () => res.end());
}

