import json
s=open('src/shell.html').read()
s=s.replace('__PIT__',json.dumps(open('src/pit.tsv').read())).replace('__WELL__',json.dumps(open('src/well.tsv').read()))
s=s.replace('__ENGINE__',open('src/engine.js').read()).replace('__APP__',open('src/app.js').read())
open('index.html','w').write(s)
import base64
s=open('index.html').read()
s=s.replace('__LOGO__','data:image/webp;base64,'+base64.b64encode(open('src/logo.webp','rb').read()).decode())
open('index.html','w').write(s)
