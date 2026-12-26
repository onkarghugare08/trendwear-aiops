import Coupon from "../models/coupon.model.js";
import Order from "../models/order.model.js";
import Product from "../models/product.model.js";
import { stripe } from "../lib/stripe.js";

export const createCheckoutSession = async (req, res) => {
	try {
		const { products: requestedItems, couponCode } = req.body;

		if (!Array.isArray(requestedItems) || requestedItems.length === 0) {
			return res.status(400).json({ message: "Invalid or empty products array" });
		}

		const isValidItem = (item) =>
			/^[0-9a-fA-F]{24}$/.test(item?._id) && Number.isInteger(item.quantity) && item.quantity > 0;
		if (!requestedItems.every(isValidItem)) {
			return res.status(400).json({ message: "Your cart contains an invalid item or quantity" });
		}

		// Only ids and quantities come from the client. Names and prices must come from the database.
		const dbProducts = await Product.find({ _id: { $in: requestedItems.map((item) => item._id) } }).lean();
		const productsById = new Map(dbProducts.map((product) => [product._id.toString(), product]));
		const products = requestedItems.map((item) => ({
			...productsById.get(item._id.toLowerCase()),
			quantity: item.quantity,
		}));
		if (products.some((product) => !product._id)) {
			return res.status(400).json({ message: "A product in your cart is no longer available" });
		}

		let totalAmount = 0;

		const lineItems = products.map((product) => {
			const amount = Math.round(product.price * 100); // stripe wants u to send in the format of cents
			totalAmount += amount * product.quantity;

			return {
				price_data: {
					currency: "usd",
					product_data: {
						name: product.name,
						images: [product.image],
					},
					unit_amount: amount,
				},
				quantity: product.quantity,
			};
		});

		let coupon = null;
		if (couponCode) {
			coupon = await Coupon.findOne({ code: couponCode, userId: req.user._id, isActive: true });
			if (coupon) {
				totalAmount -= Math.round((totalAmount * coupon.discountPercentage) / 100);
			}
		}

		const session = await stripe.checkout.sessions.create({
			payment_method_types: ["card"],
			line_items: lineItems,
			mode: "payment",
			success_url: `${process.env.CLIENT_URL}/purchase-success?session_id={CHECKOUT_SESSION_ID}`,
			cancel_url: `${process.env.CLIENT_URL}/purchase-cancel`,
			discounts: coupon
				? [
						{
							coupon: await createStripeCoupon(coupon.discountPercentage),
						},
				  ]
				: [],
			metadata: {
				userId: req.user._id.toString(),
				couponCode: couponCode || "",
				products: JSON.stringify(
					products.map((p) => ({
						id: p._id,
						quantity: p.quantity,
						price: p.price,
					}))
				),
			},
		});

		res.status(200).json({ id: session.id, totalAmount: totalAmount / 100 });
	} catch (error) {
		console.error("Error processing checkout:", error);
		res.status(500).json({ message: "Error processing checkout" });
	}
};

export const checkoutSuccess = async (req, res) => {
	try {
		const { sessionId } = req.body;
		if (typeof sessionId !== "string" || !sessionId) {
			return res.status(400).json({ message: "Invalid session ID" });
		}

		const session = await stripe.checkout.sessions.retrieve(sessionId);

		if (session.metadata?.userId !== req.user._id.toString()) {
			return res.status(404).json({ message: "Checkout session not found" });
		}

		if (session.payment_status !== "paid") {
			return res.status(402).json({ message: "Payment has not been completed" });
		}

		// The customer may refresh the success page, so confirming twice must be harmless.
		const existingOrder = await Order.findOne({ stripeSessionId: sessionId });
		if (existingOrder) {
			return sendOrderConfirmed(res, existingOrder);
		}

		if (session.metadata.couponCode) {
			await Coupon.findOneAndUpdate(
				{
					code: session.metadata.couponCode,
					userId: session.metadata.userId,
				},
				{
					isActive: false,
				}
			);
		}

		// create a new Order
		const products = JSON.parse(session.metadata.products);
		const newOrder = new Order({
			user: session.metadata.userId,
			products: products.map((product) => ({
				product: product.id,
				quantity: product.quantity,
				price: product.price,
			})),
			totalAmount: session.amount_total / 100, // convert from cents to dollars,
			stripeSessionId: sessionId,
		});

		try {
			await newOrder.save();
		} catch (error) {
			// Unique stripeSessionId: a simultaneous request already saved this order.
			if (error.code !== 11000) throw error;
			return sendOrderConfirmed(res, await Order.findOne({ stripeSessionId: sessionId }));
		}

		// Reached once per order, so a repeated confirmation cannot earn a second coupon.
		if (session.amount_total >= 20000) {
			await createNewCoupon(session.metadata.userId);
		}

		sendOrderConfirmed(res, newOrder);
	} catch (error) {
		console.error("Error processing successful checkout:", error);
		res.status(500).json({ message: "Error processing successful checkout" });
	}
};

function sendOrderConfirmed(res, order) {
	res.status(200).json({
		success: true,
		message: "Payment successful, order created, and coupon deactivated if used.",
		orderId: order._id,
	});
}

async function createStripeCoupon(discountPercentage) {
	const coupon = await stripe.coupons.create({
		percent_off: discountPercentage,
		duration: "once",
	});

	return coupon.id;
}

async function createNewCoupon(userId) {
	await Coupon.findOneAndDelete({ userId });

	const newCoupon = new Coupon({
		code: "GIFT" + Math.random().toString(36).substring(2, 8).toUpperCase(),
		discountPercentage: 10,
		expirationDate: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000), // 30 days from now
		userId: userId,
	});

	await newCoupon.save();

	return newCoupon;
}
