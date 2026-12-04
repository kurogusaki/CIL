import "dotenv/config";
import mongoose from "mongoose";
import { loadConfig } from "./config.js";
import { createApp } from "./app.js";
import { UsageGuard } from "./services/usageGuard.js";

const config = loadConfig();
const host = "127.0.0.1";
const port = Number(process.env.PORT || config.app.port || 3001);
const usageGuard = new UsageGuard({
  limit: config.llm.monthly_request_limit
});

async function connectMongoWithRetry() {
  const mongoUri = process.env.MONGODB_URI;
  if (!mongoUri) {
    console.warn("MONGODB_URI is missing. Start MongoDB and add it to .env.");
    return;
  }

  let attempt = 0;
  while (mongoose.connection.readyState !== 1) {
    try {
      await mongoose.connect(mongoUri, { serverSelectionTimeoutMS: 8000 });
      console.log("MongoDB connected.");
      return;
    } catch (error) {
      attempt += 1;
      console.warn(
        `MongoDB connection attempt ${attempt} failed (${error.name}). Retrying in 30 seconds.`
      );
      await new Promise((resolve) => setTimeout(resolve, 30_000));
    }
  }
}

const app = createApp({ config, usageGuard });
app.listen(port, host, () => {
  console.log(`Career Assistant API listening at http://${host}:${port}`);
  void connectMongoWithRetry();
});

