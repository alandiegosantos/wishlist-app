"""Convert a trusted, offline SQLite snapshot into a transactional psql script."""
import sqlite3,sys,pathlib
db=sqlite3.connect(pathlib.Path(sys.argv[1]).resolve().as_uri()+'?mode=ro',uri=True)
if db.execute('pragma foreign_key_check').fetchone():raise ValueError('Broken references')
if not db.execute("select 1 from rate_limits where key='revision'").fetchone():raise ValueError('Missing revision')
print("BEGIN; SET LOCAL search_path=wishlist;")
tables='owners sessions lists gifts transfers rate_limits'.split()
print("LOCK TABLE "+','.join(tables)+" IN ACCESS EXCLUSIVE MODE;")
for t in tables:
 print("DO $$ BEGIN IF EXISTS(SELECT FROM "+t+(" WHERE key<>'revision'" if t=='rate_limits' else "")+") THEN RAISE EXCEPTION 'Nonempty target'; END IF; END $$;")
print("DELETE FROM rate_limits WHERE key='revision';")
for t in tables:
 cur=db.execute('SELECT * FROM '+t)
 print('COPY '+t+' ('+','.join(x[0] for x in cur.description)+') FROM STDIN;')
 n=0
 for row in cur:
  print('\t'.join(r'\N' if x is None else str(x).replace('\\','\\\\').replace('\t',r'\t').replace('\n',r'\n').replace('\r',r'\r') for x in row))
  n+=1
 print(r'\.')
 print(t,n,file=sys.stderr)
print('COMMIT;')
