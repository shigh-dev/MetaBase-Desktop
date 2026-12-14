// src/main/modules/connect/connect.csv.ts
import type { ConnectCachePage } from '../../../shared/contracts/connect/connect.sync'
// Escape delimiters and neutralize formula execution in spreadsheets. Raw exact values remain in the cache.
export function csvCell(value:string|null):string {
 let text=value??''
 if(/^[\s\u0000-\u001f\ufeff]*[=+\-@]/u.test(text)||/^[\t\r\n]/u.test(text))text="'"+text
 return '"'+text.replaceAll('"','""')+'"'
}
export function buildConnectCsv(page:ConnectCachePage,columns:readonly string[],label:string,receivedAt:number):Buffer {
 const indices=columns.map(c=>{const i=page.columns.indexOf(c);if(i<0)throw new Error('CONNECT_COLUMN_INVALID');return i})
 const head=['branch','capturedAt','receivedAt',...columns].map(csvCell).join(',')
 const stamp=new Date(page.capturedAt).toISOString(),received=new Date(receivedAt).toISOString()
 return Buffer.from('\ufeff'+[head,...page.rows.map(row=>[label,stamp,received,...indices.map(i=>row[i])].map(csvCell).join(','))].join('\r\n')+'\r\n','utf8')
}
