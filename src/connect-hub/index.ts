// src/connect-hub/index.ts
import { resolve } from 'node:path'
import { startHubService } from './service'
async function main():Promise<void>{
  if(process.argv.length!==3)throw new Error('Usage: pnpm exec tsx src/connect-hub/index.ts <private-config.json>')
  const hub=await startHubService(resolve(process.argv[2]))
  console.log(`MetaBase Connect Hub: ${hub.address}`)
  for(const sig of ['SIGINT','SIGTERM'] as const)process.once(sig,()=>{void hub.stop().catch(()=>{process.exitCode=1})})
}
void main().catch(error=>{console.error(error instanceof Error?error.message:'HUB_START_FAILED');process.exitCode=1})
