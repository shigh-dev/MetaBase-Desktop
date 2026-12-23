from pathlib import Path
import sqlite3,re,json,hashlib
root=Path(__file__).resolve().parents[2]
db=sqlite3.connect(':memory:')
for m in sorted((root/'prisma/migrations').glob('*/migration.sql')):
 db.executescript(m.read_text(encoding='utf-8-sig'));print('OK',m.parent.name)
assert db.execute('PRAGMA integrity_check').fetchall()==[('ok',)]
assert not db.execute('PRAGMA foreign_key_check').fetchall()
def hash_table(name):
 cols=[dict(name=c[1],type=c[2].upper(),notNull=bool(c[3]),primaryKey=c[5],hidden=c[6]) for c in db.execute(f'PRAGMA main.table_xinfo("{name}")')]
 fks=[dict(id=f[0],seq=f[1],table=f[2],**{'from':f[3]},to=f[4],onUpdate=f[5],onDelete=f[6],match=f[7]) for f in db.execute(f'PRAGMA main.foreign_key_list("{name}")')]
 fks.sort(key=lambda v:(v['id'],v['seq']))
 return hashlib.sha256(json.dumps(dict(name=name,columns=cols,foreignKeys=fks),ensure_ascii=False,separators=(',',':')).encode()).hexdigest()
policy=(root/'src/main/modules/backup/backup.policy.ts').read_text(encoding='utf-8-sig')
items=re.findall(r"^\s*(\w+): \['[A-Z_]+', '([0-9a-f]{64})'\]",policy,re.M)
assert items
tables={x[0] for x in db.execute("SELECT name FROM sqlite_master WHERE type='table'")}
assert not [n for n,h in items if n in tables and hash_table(n)!=h]
assert 'PartyEvidence' in tables
print('OK:',len(items),'policy fingerprints; empty SQLite migration chain')
