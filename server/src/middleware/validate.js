export function validate(schemas) {
  return (req, res, next) => {
    const validated = {}
    const errors = []
    for (const [source, schema] of Object.entries(schemas)) {
      const result = schema.safeParse(req[source])
      if (result.success) validated[source] = result.data
      else result.error.issues.forEach((issue) => errors.push({ field: [source, ...issue.path].join('.'), message: issue.message }))
    }
    if (errors.length) return res.status(400).json({ success: false, message: 'Validation failed', errors })
    req.validated = { ...req.validated, ...validated }
    return next()
  }
}
