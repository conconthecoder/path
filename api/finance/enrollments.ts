import { hubDeps } from '../../src/server/deps.ts'
import { nodeHandler } from '../../src/server/node-handler.ts'

export default nodeHandler('/api/finance/enrollments', hubDeps)
