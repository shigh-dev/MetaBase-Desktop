// src/main/modules/connect/connect.sync-stream.ts
import { CONNECT_MAX_FRAME } from '../../../shared/contracts/connect/connect.protocol'
import { encodeFrame } from './connect.framing'
// One request outstanding per stream. Retain only one bounded frame and its remainder.
export interface FramedStream extends AsyncIterable<{subarray():Uint8Array}> {
 send(data:Uint8Array):boolean
 onDrain(options:{signal:AbortSignal}):void|Promise<void>
 abort(error:Error):void
}
export class ConnectFrameChannel {
 private readonly iterator:AsyncIterator<{subarray():Uint8Array}>
 private remainder:Uint8Array=new Uint8Array(0)
 constructor(private readonly stream:FramedStream,private readonly maxFrame=CONNECT_MAX_FRAME){if(!Number.isSafeInteger(maxFrame)||maxFrame<1||maxFrame>CONNECT_MAX_FRAME)throw new Error('CONNECT_FRAME_INVALID');this.iterator=stream[Symbol.asyncIterator]()}
 private async readExact(size:number):Promise<Buffer>{const data=Buffer.allocUnsafe(size);let offset=0;while(offset<size){if(!this.remainder.length){const part=await this.iterator.next();if(part.done)throw new Error('CONNECT_STREAM_EOF');this.remainder=part.value.subarray();if(this.remainder.length>2*(CONNECT_MAX_FRAME+4))throw new Error('CONNECT_FRAME_INVALID');if(!this.remainder.length)throw new Error('CONNECT_FRAME_INVALID')}const n=Math.min(size-offset,this.remainder.length);data.set(this.remainder.subarray(0,n),offset);offset+=n;this.remainder=this.remainder.subarray(n)}return data}
 async receive():Promise<unknown>{const header=await this.readExact(4),size=header.readUInt32BE(0);if(size<1||size>this.maxFrame)throw new Error('CONNECT_FRAME_INVALID');const bytes=await this.readExact(size);return JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes))}
 async send(value:unknown,signal:AbortSignal):Promise<void>{signal.throwIfAborted();const frame=encodeFrame(value);if(frame.length>this.maxFrame+4)throw new Error('CONNECT_FRAME_INVALID');if(!this.stream.send(frame))await this.stream.onDrain({signal});signal.throwIfAborted()}
}
