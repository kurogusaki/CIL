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

let connectionAttempt = null;

function connectMongo() {
  const mongoUri = process.env.MONGODB_URI;
  if (!mongoUri) {
    return Promise.reject(new Error("MONGODB_URI is not configured."));
  }
  if (mongoose.connection.readyState === 1) return Promise.resolve();
  if (connectionAttempt) return connectionAttempt;

  connectionAttempt = mongoose.connect(mongoUri, { serverSelectionTimeoutMS: 8000 })
    .then(() => {
      console.log("MongoDB connected.");
    })
    .finally(() => {
      connectionAttempt = null;
    });
  return connectionAttempt;
}

async function reconnectDatabase() {
  try {
    await connectMongo();
  } catch (error) {
    throw new Error(
      process.env.MONGODB_URI
        ? `MongoDB reconnection failed (${error.name || "connection error"}).`
        : "MONGODB_URI is not configured."
    );
  }
}

async function connectMongoWithRetry() {
  if (!process.env.MONGODB_URI) {
    console.warn("MONGODB_URI is missing. Start MongoDB and add it to .env.");
    return;
  }

  let attempt = 0;
  while (mongoose.connection.readyState !== 1) {
    try {
      await connectMongo();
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

const app = createApp({ config, usageGuard, reconnectDatabase });
app.listen(port, host, () => {
  console.log(`Career Assistant API listening at http://${host}:${port}`);
  void connectMongoWithRetry();
});

