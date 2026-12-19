export async function recordActivity(prisma, { userId, type, entityId, title, occurredAt }) {
  return prisma.activity.create({ data: { userId, type, entityId, title, ...(occurredAt ? { occurredAt } : {}) } })
}
