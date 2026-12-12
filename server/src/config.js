import dotenv from 'dotenv'
import {fileURLToPath} from 'node:url'
import {z} from 'zod'

dotenv.config({path:fileURLToPath(new URL('../.env',import.meta.url))})
export const config=z.object({
  PORT:z.coerce.number().default(5000),NODE_ENV:z.string().default('development'),
  MONGODB_URI:z.string().min(1).default('mongodb://127.0.0.1:27017/agentconnect'),
  JWT_SECRET:z.string().min(32).optional(),CLIENT_URL:z.string().url().default('http://localhost:5173'),
  GROQ_API_KEY:z.string().optional(),GROQ_MODEL:z.string().default('openai/gpt-oss-20b'),
  EMBEDDING_MODEL:z.string().default('Xenova/all-MiniLM-L6-v2'),EMBEDDING_MODE:z.enum(['transformer','concept']).default('transformer'),
  AI_MODE:z.enum(['live','simulation']).default('simulation'),DEMO_ENABLED:z.enum(['true','false']).default('false'),
  ROUTING_THRESHOLD:z.coerce.number().min(0).max(1).optional(),
  MAX_NOTIFICATIONS_PER_POST:z.coerce.number().int().min(1).max(20).default(5),
  MAX_CANDIDATES:z.coerce.number().int().min(1).max(10000).default(5000),
}).parse(process.env)
config.ROUTING_THRESHOLD ??= config.EMBEDDING_MODE==='concept'?.5:.31
