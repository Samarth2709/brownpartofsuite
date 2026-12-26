"""Card pictures of the ready-made people, drawn by the page itself in the
light of the suite. Needs a served build. Nothing leaves this machine.

  PORT=4352 private/venv/bin/python scripts/people/portraits.py [id ...]
"""
import sys,base64
from pathlib import Path
here=Path(__file__).resolve().parent;sys.path.insert(0,str(here.parent))
import capture
from playwright.sync_api import sync_playwright
out=here.parent.parent/'public'/'life'
with sync_playwright() as p:
 b=capture.launch(p)
 try:
  # The cards ask for the very pictures this makes, so their absence is no fault.
  pg=b.new_page(viewport={'width':1000,'height':1000});pg.on('pageerror',lambda e:print('Browser exception',e))
  pg.goto(capture.base+'?inspect&cold')
  pg.locator('html[data-ready=true]').wait_for(state='attached',timeout=120000)
  ids=sys.argv[1:] or pg.evaluate("h206.studio.store.everyone().filter(p=>p.preset).map(p=>p.spec.id)")
  for who in ids:
   url=pg.evaluate("""async who=>{
     const s=h206.studio;s.enter();await h206.crew.become(s.store.find(who).spec)
     // Let the idle settle and the eyes come forward.
     for(let i=0;i<50;i++)h206.render(1/30)
     return s.photo(240,300,.88)}""",who)
   data=base64.b64decode(url.split(',',1)[1]);(out/f'face-{who}.webp').write_bytes(data);print(who,len(data))
 finally:b.close()
