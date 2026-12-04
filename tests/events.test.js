import test from "node:test";
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { createProjectEventHub } from "../server/events.js";

test("project event hub replays latest state and streams updates", () => {
  const hub = createProjectEventHub();
  const request = new EventEmitter();
  const chunks = [];
  const response = {
    writableEnded: false,
    status(code) { this.statusCode = code; return this; },
    set(headers) { this.headers = headers; return this; },
    flushHeaders() {},
    write(chunk) { chunks.push(chunk); }
  };

  hub.publish("project-1", { phase: "starting", message: "Starting" });
  hub.subscribe("project-1", request, response, { phase: "draft" });
  hub.publish("project-1", { phase: "ready", message: "Done" });

  assert.equal(response.statusCode, 200);
  assert.equal(response.headers["Content-Type"], "text/event-stream");
  assert.match(chunks[0], /"phase":"starting"/);
  assert.match(chunks[1], /"phase":"ready"/);

  request.emit("close");
  hub.publish("project-1", { phase: "later" });
  assert.equal(chunks.length, 2);
});
