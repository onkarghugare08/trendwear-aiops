import Redis from "ioredis";
import dotenv from "dotenv";

dotenv.config();

// TLS is chosen by the URL scheme: rediss:// uses it, redis:// does not.
export const redis = new Redis(process.env.REDIS_URL, {
  maxRetriesPerRequest: null,
});

redis.on("connect", () => {
  console.log("✅ Redis Connected");
});

redis.on("error", (err) => {
  console.log("❌ Redis Error:", err);
});
