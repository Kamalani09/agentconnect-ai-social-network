import {defineConfig} from 'vitest/config'
export default defineConfig({test:{exclude:['**/node_modules/**','**/dist/**','e2e/**'],env:{EMBEDDING_MODE:'concept',AI_MODE:'simulation',DEMO_ENABLED:'true'},testTimeout:30000,hookTimeout:420000}})
