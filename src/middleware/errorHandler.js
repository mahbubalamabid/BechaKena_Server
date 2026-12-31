export function notFoundHandler(req, res) {
  res.status(404).json({
    success: false,
    message: "API route not found.",
  });
}

export function errorHandler(err, req, res, _next) {
  console.error("Unhandled Express error:", err?.message || err);
  const status = err?.status || 500;
  res.status(status).json({
    success: false,
    message: err?.message || "Internal server error.",
  });
}
