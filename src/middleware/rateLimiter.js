const buckets = new Map();

export function createRateLimiter({
  windowMs = 60_000,
  max = 30,
  message = "Too many requests. Please wait a moment and try again.",
} = {}) {
  return (req, res, next) => {
    const key = req.user?.id || req.ip || "anonymous";
    const now = Date.now();
    const entry = buckets.get(key);

    if (!entry || entry.resetAt <= now) {
      buckets.set(key, { count: 1, resetAt: now + windowMs });
      return next();
    }

    if (entry.count >= max) {
      const retryAfter = Math.ceil((entry.resetAt - now) / 1000);
      res.setHeader("Retry-After", String(Math.max(retryAfter, 1)));
      return res.status(429).json({
        success: false,
        message,
      });
    }

    entry.count += 1;
    return next();
  };
}
