import { rateLimit } from "express-rate-limit";

// Counters live in this process's memory: they reset on restart and are not
// shared between backend replicas.

// Counts failed logins only, so normal use never hits it.
export const loginLimiter = rateLimit({
	windowMs: 15 * 60 * 1000,
	limit: 10,
	skipSuccessfulRequests: true,
	standardHeaders: "draft-8",
	legacyHeaders: false,
	message: { message: "Too many failed login attempts. Please try again in 15 minutes." },
});

export const signupLimiter = rateLimit({
	windowMs: 60 * 60 * 1000,
	limit: 20,
	standardHeaders: "draft-8",
	legacyHeaders: false,
	message: { message: "Too many signup attempts. Please try again later." },
});
