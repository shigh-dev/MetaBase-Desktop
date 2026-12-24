// Convert dates chosen in the UI's local timezone to canonical UTC boundaries.
// An inclusive end-day is encoded as the next local midnight (exclusive).
function localMidnight(s:string):Date|null{
 if(!/^\d{4}-\d{2}-\d{2}$/.test(s))return null
 const [y,m,d]=s.split('-').map(Number)
 if(y<1900||y>9998)return null
 const date=new Date(y,m-1,d,0,0,0,0)
 return date.getFullYear()===y&&date.getMonth()===m-1&&date.getDate()===d?date:null
}
export function historyLocalDateRange(from:string|null,to:string|null):{fromUtc:string|null;toUtcExclusive:string|null}|null{
 const start=from===null?null:localMidnight(from),end=to===null?null:localMidnight(to)
 if(from!==null&&!start||to!==null&&!end||start&&end&&start.getTime()>end.getTime())return null
 if(end)end.setDate(end.getDate()+1)
 return {fromUtc:start?.toISOString()??null,toUtcExclusive:end?.toISOString()??null}
}
