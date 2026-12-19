export function routeNotFound(req, res) {
  res.status(404).json({ success: false, message: 'API route not found', errors: [] })
}
