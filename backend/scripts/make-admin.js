// Gives an existing account the admin role.
// Usage: node scripts/make-admin.js user@example.com
import dotenv from "dotenv";
import mongoose from "mongoose";
import User from "../models/user.model.js";

dotenv.config();

const email = process.argv[2]?.trim().toLowerCase();
if (!email) {
	console.error("Usage: node scripts/make-admin.js <email>");
	process.exit(1);
}

try {
	await mongoose.connect(process.env.MONGO_URI);
	const user = await User.findOneAndUpdate({ email }, { role: "admin" });
	if (user) {
		console.log(`${email} is now an admin`);
	} else {
		console.error(`No account found for ${email}. Sign up on the site first.`);
		process.exitCode = 1;
	}
} catch (error) {
	console.error("Failed to update user:", error.message);
	process.exitCode = 1;
} finally {
	await mongoose.disconnect();
}
