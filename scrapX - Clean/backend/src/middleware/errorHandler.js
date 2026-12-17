export function notFound(req, res) {
  res.status(404).json({ message: `Route not found: ${req.method} ${req.originalUrl}` });
}

export function errorHandler(error, req, res, next) {
  if (res.headersSent) return next(error);

  const status = error.status || (error.code === 11000 ? 409 : error.name === "ValidationError" || error.name === "MulterError" ? 400 : 500);
  const message = error.code === 11000
    ? "That username or record is already in use."
    : error.code === "LIMIT_FILE_SIZE"
      ? "Documents must be 10 MB or smaller."
    : error.message || "Internal server error";

  console.error(error);
  res.status(status).json({ message });
}
