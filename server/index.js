import "dotenv/config";
import mongoose from "mongoose";
import { loadConfig } from "./config.js";
import { createApp } from "./app.js";
import { UsageGuard } from "./services/usageGuard.js";

const config = loadConfig();
const host = "127.0.0.1";
const port = Number(process.env.PORT || config.app.port || 3001);

async function start() {
  let usageGuard;
  const mongoUri = process.env.MONGODB_URI;

  if (!mongoUri) {
    console.warn("MONGODB_URI is missing. Start MongoDB and add it to .env.");
  } else {
    try {
      await mongoose.connect(mongoUri, { serverSelectionTimeoutMS: 8000 });
      usageGuard = new UsageGuard({
        limit: config.llm.monthly_request_limit
      });
      console.log("MongoDB connected.");
    } catch (error) {
      console.warn("MongoDB unavailable:", error.message);
    }
  }

  const app = createApp({ config, usageGuard });
  app.listen(port, host, () => {
    console.log(`Career Assistant API listening at http://${host}:${port}`);
  });
}

start();

