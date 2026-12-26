import client from "prom-client";

client.collectDefaultMetrics();

const requestDuration = new client.Histogram({
	name: "http_request_duration_seconds",
	help: "HTTP request duration",
	labelNames: ["method", "route", "status"],
	buckets: [0.01, 0.05, 0.1, 0.25, 0.5, 1, 2.5, 5],
});

export const metricsMiddleware = (req, res, next) => {
	const stop = requestDuration.startTimer();
	res.on("finish", () => {
		// The route pattern, not the URL: raw ids would create endless series.
		const route = req.baseUrl && req.route ? req.baseUrl + req.route.path : "unmatched";
		stop({ method: req.method, route, status: res.statusCode });
	});
	next();
};

export const metricsHandler = async (req, res) => {
	res.set("Content-Type", client.register.contentType);
	res.end(await client.register.metrics());
};
