export function sendSseStream(req, res) {
  res.status(200);
  res.set({
    "Content-Type": "text/event-stream",
    "Cache-Control": "no-cache",
    Connection: "keep-alive"
  });
  res.flushHeaders();
  res.write(`data: ${JSON.stringify({ phase: "idle", message: "Pip is ready." })}\n\n`);

  const close = () => res.end();
  req.on("close", close);
  return () => {
    req.off("close", close);
  };
}

