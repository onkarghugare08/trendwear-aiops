// Needs MongoDB and Redis. CI provides them; locally see "Tests" in the README.
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import mongoose from "mongoose";

process.env.MONGO_URI ||= "mongodb://localhost:27017/trendwear_test";
process.env.REDIS_URL ||= "redis://localhost:6379";
process.env.ACCESS_TOKEN_SECRET ||= "test-access-secret";
process.env.REFRESH_TOKEN_SECRET ||= "test-refresh-secret";
process.env.STRIPE_SECRET_KEY ||= "sk_test_placeholder";
// The suite wipes the database, so refuse anything that isn't a test one.
assert.match(new URL(process.env.MONGO_URI).pathname, /_test$/, "MONGO_URI must name a *_test database");

const { default: app } = await import("../app.js");
const { stripe } = await import("../lib/stripe.js");
const { redis } = await import("../lib/redis.js");
const { default: User } = await import("../models/user.model.js");
const { default: Product } = await import("../models/product.model.js");
const { default: Order } = await import("../models/order.model.js");
const { default: Coupon } = await import("../models/coupon.model.js");

const PASSWORD = "test-pass-1";
let server, base, cookie, userId, jeans, shirt;

const call = async (method, path, body, headers = {}) => {
	const res = await fetch(base + path, {
		method,
		headers: { "content-type": "application/json", cookie: cookie ?? "", ...headers },
		body: body && JSON.stringify(body),
	});
	const text = await res.text();
	let json;
	try {
		json = JSON.parse(text);
	} catch {
		json = text;
	}
	return { status: res.status, body: json, cookies: res.headers.getSetCookie() };
};

const signIn = async (email) => {
	const res = await call("POST", "/api/auth/login", { email, password: PASSWORD });
	assert.equal(res.status, 200);
	cookie = res.cookies.map((c) => c.split(";")[0]).join("; ");
};

const session = (overrides = {}) => ({
	payment_status: "paid",
	amount_total: 30000,
	metadata: {
		userId,
		couponCode: "",
		products: JSON.stringify([{ id: jeans.id, quantity: 2, price: 150 }]),
	},
	...overrides,
});

before(async () => {
	await mongoose.connect(process.env.MONGO_URI);
	await mongoose.connection.dropDatabase();
	await Promise.all([User.init(), Product.init(), Order.init(), Coupon.init()]);
	[jeans, shirt] = await Product.create([
		{ name: "Jeans", description: "d", price: 150, image: "https://example.test/a.jpg", category: "jeans" },
		{ name: "Shirt", description: "d", price: 20, image: "https://example.test/b.jpg", category: "shirts" },
	]);
	await new Promise((resolve) => (server = app.listen(0, resolve)));
	base = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
	server.close();
	await mongoose.disconnect();
	redis.disconnect();
});

test("health, readiness and metrics endpoints respond", async () => {
	assert.equal((await call("GET", "/healthz")).status, 200);
	assert.equal((await call("GET", "/readyz")).status, 200);
	await call("GET", "/api/products/category/jeans");
	const metrics = (await call("GET", "/metrics")).body;
	assert.match(metrics, /route="\/api\/products\/category\/:category"/);
});

test("signup creates a customer, even when the request asks for admin", async () => {
	const res = await call("POST", "/api/auth/signup", { name: "T", email: "t@example.test", password: PASSWORD, role: "admin" });
	assert.equal(res.status, 201);
	assert.equal(res.body.role, "customer");
	userId = res.body._id;
	assert.match((await User.findById(userId)).password, /^\$2[aby]\$/);
});

test("signup rejects duplicates and short passwords with a useful message", async () => {
	assert.equal((await call("POST", "/api/auth/signup", { name: "T", email: "t@example.test", password: PASSWORD })).status, 400);
	const short = await call("POST", "/api/auth/signup", { name: "T", email: "s@example.test", password: "x" });
	assert.equal(short.status, 400);
	assert.match(short.body.message, /at least 6 characters/);
});

test("login, profile and token refresh", async () => {
	assert.equal((await call("POST", "/api/auth/login", { email: "t@example.test", password: "wrong" })).status, 400);
	await signIn("t@example.test");
	const profile = await call("GET", "/api/auth/profile");
	assert.equal(profile.status, 200);
	assert.equal(profile.body.password, undefined);
	assert.equal((await call("POST", "/api/auth/refresh-token")).status, 200);
});

test("customers cannot use admin endpoints", async () => {
	assert.equal((await call("GET", "/api/analytics")).status, 403);
	assert.equal((await call("GET", "/api/products")).status, 403);
	assert.equal((await call("DELETE", `/api/products/${shirt.id}`)).status, 403);
});

test("cart add, update, remove and clear", async () => {
	for (const p of [jeans, jeans, shirt]) await call("POST", "/api/cart", { productId: p.id });
	const quantity = (cart) => cart.body.find((i) => i._id === jeans.id)?.quantity;
	assert.equal(quantity(await call("GET", "/api/cart")), 2);
	await call("PUT", `/api/cart/${jeans.id}`, { quantity: 5 });
	assert.equal(quantity(await call("GET", "/api/cart")), 5);
	await call("DELETE", "/api/cart", { productId: shirt.id });
	assert.equal((await call("GET", "/api/cart")).body.length, 1);
	await call("DELETE", "/api/cart", {});
	assert.deepEqual((await call("GET", "/api/cart")).body, []);
});

test("checkout charges the database price, not the one the client sends", async (t) => {
	const create = t.mock.method(stripe.checkout.sessions, "create", async () => ({ id: "cs_1" }));
	const res = await call("POST", "/api/payments/create-checkout-session", {
		products: [{ _id: jeans.id, price: 0.5, quantity: 1 }],
	});
	assert.equal(res.status, 200);
	assert.equal(create.mock.calls[0].arguments[0].line_items[0].price_data.unit_amount, 15000);
});

test("checkout rejects bad quantities and unknown products", async (t) => {
	const create = t.mock.method(stripe.checkout.sessions, "create", async () => ({ id: "cs_x" }));
	for (const item of [{ _id: jeans.id, quantity: -1 }, { _id: "0".repeat(24), quantity: 1 }, { _id: "mock-1", quantity: 1 }]) {
		assert.equal((await call("POST", "/api/payments/create-checkout-session", { products: [item] })).status, 400);
	}
	assert.equal(create.mock.callCount(), 0);
});

test("unpaid sessions and other users' sessions are not confirmed", async (t) => {
	const retrieve = t.mock.method(stripe.checkout.sessions, "retrieve", async () => session({ payment_status: "unpaid" }));
	assert.equal((await call("POST", "/api/payments/checkout-success", { sessionId: "cs_1" })).status, 402);
	retrieve.mock.mockImplementation(async () => session({ metadata: { userId: "someone-else" } }));
	assert.equal((await call("POST", "/api/payments/checkout-success", { sessionId: "cs_1" })).status, 404);
	assert.equal(await Order.countDocuments(), 0);
});

test("confirming a payment many times creates one order and one coupon", async (t) => {
	t.mock.method(stripe.checkout.sessions, "retrieve", async () => session());
	const confirm = () => call("POST", "/api/payments/checkout-success", { sessionId: "cs_1" });
	const results = [...(await Promise.all([confirm(), confirm(), confirm()])), await confirm()];
	assert.deepEqual(results.map((r) => r.status), [200, 200, 200, 200]);
	assert.equal(await Order.countDocuments(), 1);
	assert.equal(await Coupon.countDocuments(), 1);
});

test("coupon validates, then expires", async () => {
	const { code } = (await call("GET", "/api/coupons")).body;
	assert.equal((await call("POST", "/api/coupons/validate", { code })).body.discountPercentage, 10);
	await Coupon.updateOne({ code }, { expirationDate: new Date(0) });
	assert.equal((await call("POST", "/api/coupons/validate", { code })).status, 404);
});

test("admins can manage products and see analytics", async () => {
	await User.updateOne({ _id: userId }, { role: "admin" });
	const analytics = await call("GET", "/api/analytics");
	assert.equal(analytics.body.analyticsData.totalRevenue, 300);
	assert.equal((await call("PATCH", `/api/products/${jeans.id}`)).body.isFeatured, true);
	const invalid = await call("POST", "/api/products", { name: "n" });
	assert.equal(invalid.status, 400);
	await Product.updateOne({ _id: shirt.id }, { $set: { image: "" } });
	assert.equal((await call("DELETE", `/api/products/${shirt.id}`)).status, 200);
});

test("server errors do not leak details", async () => {
	const res = await call("PATCH", "/api/products/not-an-id");
	assert.equal(res.status, 500);
	assert.deepEqual(res.body, { message: "Server error" });
});

test("repeated failed logins are blocked, per client address", async () => {
	const attempt = (ip) => call("POST", "/api/auth/login", { email: "x@example.test", password: "wrong" }, { "x-forwarded-for": ip });
	const statuses = [];
	for (let i = 0; i < 11; i++) statuses.push((await attempt("203.0.113.1")).status);
	assert.equal(statuses[9], 400);
	assert.equal(statuses[10], 429);
	assert.equal((await attempt("203.0.113.2")).status, 400);
});
