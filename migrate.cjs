const db = new (require('node:sqlite').DatabaseSync)('wishlist.sqlite')
db.exec(require('node:fs').readFileSync('migrations/001.sql','utf8'))
db.close()
