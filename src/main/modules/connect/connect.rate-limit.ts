// src/main/modules/connect/connect.rate-limit.ts
import { performance } from 'node:perf_hooks'
export class ConnectRateLimit {
  private start=performance.now()
  private count=0
  private active=0
  private pairStart=performance.now()
  private pairCount=0
  allowPair():boolean{const now=performance.now();if(now-this.pairStart>=60_000){this.pairStart=now;this.pairCount=0}return ++this.pairCount<=20}
  acquire(): (()=>void) | null {
    const now=performance.now()
    if (now-this.start >= 60_000) { this.start=now; this.count=0 }
    if (this.count >= 120 || this.active >= 8) return null
    this.count++; this.active++
    let released=false
    return ()=>{ if (!released) { released=true; this.active-- } }
  }
}
