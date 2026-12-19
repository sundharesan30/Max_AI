export function ok(res, data, status = 200) {
  return res.status(status).json({ success: true, data })
}

export function noContent(res) {
  return res.status(204).end()
}
