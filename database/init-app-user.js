// Runs once, when the MongoDB volume is empty.
// The backend uses this account, not root.
db.getSiblingDB("trendwear").createUser({
	user: process.env.MONGO_APP_USER,
	pwd: process.env.MONGO_APP_PASSWORD,
	roles: [{ role: "readWrite", db: "trendwear" }],
});
