import { PrismaClient } from '@prisma/client'

let prisma = new PrismaClient({
  log: process.env.NODE_ENV === 'development' ? ['warn', 'error'] : ['error'],
})

export function getPrisma() {
  return prisma
}

export function setPrismaForTests(client) {
  if (process.env.NODE_ENV !== 'test') throw new Error('Database injection is test-only')
  prisma = client
}

export async function disconnectDatabase() {
  await prisma.$disconnect?.()
}
