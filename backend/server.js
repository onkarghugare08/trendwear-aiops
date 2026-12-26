import mongoose from "mongoose";
import app from "./app.js";
import { connectDB } from "./lib/db.js";
import { redis } from "./lib/redis.js";

const PORT = process.env.PORT || 5000;

const server = app.listen(PORT, () => {
	console.log("Server is running on http://localhost:" + PORT);
	connectDB();
});

// Finish in-flight requests before exiting, so deployments don't drop any.
const shutdown = (signal) => {
	console.log(`${signal} received, shutting down`);
	server.close(async () => {
		await mongoose.disconnect();
		redis.disconnect();
		process.exit(0);
	});
	server.closeIdleConnections();
	setTimeout(() => process.exit(1), 20_000).unref();
};

process.on("SIGTERM", () => shutdown("SIGTERM"));
process.on("SIGINT", () => shutdown("SIGINT"));
