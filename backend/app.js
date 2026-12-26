import express from "express";
import dotenv from "dotenv";
import cookieParser from "cookie-parser";
import path from "path";

import authRoutes from "./routes/auth.route.js";
import productRoutes from "./routes/product.route.js";
import cartRoutes from "./routes/cart.route.js";
import couponRoutes from "./routes/coupon.route.js";
import paymentRoutes from "./routes/payment.route.js";
import analyticsRoutes from "./routes/analytics.route.js";

import mongoose from "mongoose";
import { redis } from "./lib/redis.js";
import { metricsHandler, metricsMiddleware } from "./lib/metrics.js";

dotenv.config();

const app = express();
// Number of proxies in front of the API, so req.ip is the real client:
// 1 for Docker Compose (nginx), 2 on AWS (CloudFront, then the ALB).
app.set("trust proxy", Number(process.env.TRUST_PROXY_HOPS || 1));

// Not under /api, so neither nginx nor the ALB exposes these publicly.
app.get("/healthz", (req, res) => res.json({ status: "ok" }));
app.get("/readyz", (req, res) => {
	const ready = mongoose.connection.readyState === 1 && redis.status === "ready";
	res.status(ready ? 200 : 503).json({ status: ready ? "ready" : "not ready" });
});
app.get("/metrics", metricsHandler);
app.use(metricsMiddleware);

const __dirname = path.resolve();

app.use(express.json({ limit: "10mb" })); // allows you to parse the body of the request
app.use(cookieParser());

app.use("/api/auth", authRoutes);
app.use("/api/products", productRoutes);
app.use("/api/cart", cartRoutes);
app.use("/api/coupons", couponRoutes);
app.use("/api/payments", paymentRoutes);
app.use("/api/analytics", analyticsRoutes);

if (process.env.NODE_ENV === "production") {
	app.use(express.static(path.join(__dirname, "/frontend/dist")));

	app.get("*", (req, res) => {
		res.sendFile(path.resolve(__dirname, "frontend", "dist", "index.html"));
	});
}

export default app;
