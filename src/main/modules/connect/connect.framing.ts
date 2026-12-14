// src/main/modules/connect/connect.framing.ts
import { CONNECT_MAX_FRAME } from '../../../shared/contracts/connect/connect.protocol'
export function encodeFrame(value: unknown): Uint8Array {
  const data=Buffer.from(JSON.stringify(value),'utf8')
  if(data.length===0 || data.length>CONNECT_MAX_FRAME) throw new Error('CONNECT_FRAME_INVALID')
  const frame=Buffer.allocUnsafe(4+data.length); frame.writeUInt32BE(data.length); data.copy(frame,4); return frame
}
// Fixed allocation, incremental parsing. Reject trailing bytes; exactly one message per direction.
export class ConnectFrameReader {
  private buffer=Buffer.alloc(4+CONNECT_MAX_FRAME)
  private used=0
  private length: number | null=null
  append(chunk: Uint8Array): void {
    if(chunk.length>this.buffer.length-this.used) throw new Error('CONNECT_FRAME_INVALID')
    this.buffer.set(chunk,this.used); this.used+=chunk.length
    if(this.length===null && this.used>=4) { this.length=this.buffer.readUInt32BE(0); if(this.length<1 || this.length>CONNECT_MAX_FRAME) throw new Error('CONNECT_FRAME_INVALID') }
    if(this.length!==null && this.used>4+this.length) throw new Error('CONNECT_FRAME_INVALID')
  }
  finish(): unknown {
    if(this.length===null || this.used!==4+this.length) throw new Error('CONNECT_FRAME_INVALID')
    return JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(this.buffer.subarray(4,this.used)))
  }
}
