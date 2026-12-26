"""Small pictures of the wardrobe for the character editor.

  npm run dev, then PORT=5173 private/venv/bin/python scripts/people/pictures.py [id ...]
"""
import sys,base64
from pathlib import Path
here=Path(__file__).resolve().parent;sys.path.insert(0,str(here.parent))
import capture
from playwright.sync_api import sync_playwright
out=here.parent.parent/'public'/'life';total=0
with sync_playwright() as p:
 b=capture.launch(p)
 try:
  pg=b.new_page();pg.on('pageerror',lambda e:print('Browser exception',e))
  pg.goto(capture.base+'scripts/people/pictures.html');pg.locator('html[data-ready=true]').wait_for(state='attached',timeout=60000)
  for who in sys.argv[1:] or pg.evaluate('ids'):
   data=base64.b64decode(pg.evaluate('id=>shoot(id)',who).split(',',1)[1]);(out/f'wear-pic-{who}.webp').write_bytes(data);total+=len(data)
  print(total,'bytes')
 finally:b.close()
