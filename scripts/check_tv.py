"""Check the built suite controls in Chrome. Use --online to play all GTA TV clips."""
from capture import load, launch, shot, validate, sync_playwright
from pathlib import Path
import argparse

def check(browser, out, online):
    pg = load(browser, '?inspect&cold', 1440, 810)
    pg.evaluate("document.body.classList.remove('clean')")
    def snap(name):
        shot(out / (name + '.png'), pg)
    def until(js):
        pg.wait_for_function('() => ' + js, timeout=30000)
    press = pg.keyboard.press
    def put_down(mode, key=None):
        pg.evaluate('() => { window.signal=panel.material.map }')
        if key: press(key)
        else: pg.click('#stand')
        until('!h206.tv.active && h206.state.walking && !hint.hidden && hint.innerText.includes("Pick up controller")')
        assert pg.evaluate('pads.every(o=>o.visible) && panel.userData.powered && panel.material.map===signal')
        assert pg.evaluate('h206.tv.mode') == mode
    def pick_up(mode):
        press('e')
        until('h206.tv.active && h206.cam.zoom>2.3 && !h206.state.locked')
        assert pg.evaluate('h206.tv.mode') == mode
        assert pg.evaluate('panel.material.map===signal && pads.filter(o=>o.visible).length===2')
    def power_off():
        pg.click('#tv-power')
        until('!h206.tv.active && h206.state.walking && !panel.userData.powered')
        assert pg.evaluate('pads.every(o=>o.visible) && panel.material.isShaderMaterial && !h206.tv.mode && !h206.tv.video')
    pg.select_option('#shots', 'poppy')
    pg.click('#enter')
    until('!hint.hidden && hint.innerText.includes("Pet Poppy")')
    snap('poppy')
    press('e')
    pg.wait_for_timeout(375)
    snap('pet')
    press('Escape')
    pg.click('#lounge')
    until('h206.tv.active && h206.cam.zoom>2.3')
    pg.wait_for_timeout(260)
    # Read the actual scene nodes, not just the TV controls.
    pg.evaluate('''() => {
      window.panel=h206.world.mirrors.find(m=>m.userData.mirror==='tv')
      window.pads=[]
      h206.world.scene.traverse(o=>{if(o.name==='Game controller')pads.push(o)})
    }''')
    assert pg.evaluate('pads.length===3 && pads.filter(o=>o.visible).length===2 && panel.material.map.isRenderTargetTexture')
    snap('drive')
    start = pg.evaluate('[h206.walker.x,h206.walker.z]')
    pg.keyboard.down('w')
    pg.keyboard.down('Shift')
    until('h206.tv.car.speed>23')
    snap('boost')
    until('h206.tv.car.gates===1')
    pg.keyboard.up('Shift')
    pg.keyboard.down('a')
    pg.keyboard.down('Space')
    until('h206.tv.car.slip>4')
    snap('drift')
    for key in ('a','Space','w'):
        pg.keyboard.up(key)
    assert pg.evaluate('[h206.walker.x,h206.walker.z]') == start
    press('c')
    until('h206.tv.car.camera===1')
    snap('hood')
    put_down('drive', 'Escape')
    assert pg.evaluate('signal.isRenderTargetTexture && h206.tv.video===null')
    pick_up('drive')
    assert pg.evaluate('h206.tv.car.camera===1 && h206.tv.video===null')
    press('r')
    until('h206.tv.car.speed===0 && h206.tv.car.gates===0')
    press('m')
    assert pg.locator('#sound').get_attribute('aria-pressed') == 'false'
    press('m')
    print('Pickup, drive, checkpoint, drift, camera, restart and mute passed', flush=True)

    # Test the TV with a known local video feed. Never invoke a system picker,
    # capture the desktop, or require a real game/controller to run this check.
    pg.evaluate('''() => {
        const canvas=document.createElement('canvas')
        canvas.width=640;canvas.height=480
        const c=canvas.getContext('2d')
        window.testFrames=setInterval(()=>{
          c.fillStyle='#325a94';c.fillRect(0,0,640,480)
          c.font='50px sans-serif';c.fillStyle='white'
          c.fillText('Live input test',124,240)
          c.fillRect(performance.now()*.2%640,275,18,18)
        },40)
        navigator.mediaDevices.getDisplayMedia=async()=>window.source=canvas.captureStream(24)
    }''')
    pg.click('[data-input=live]')
    until('panel.material.map.isVideoTexture && h206.tv.video.currentTime>.2')
    snap('live')
    put_down('live')
    pg.evaluate('window.leftAt=h206.tv.video.currentTime')
    until('signal.image.currentTime>leftAt+.4')
    pick_up('live')
    assert pg.evaluate('source.getVideoTracks()[0].readyState==="live"')
    power_off()
    assert pg.evaluate('source.getTracks().every(t=>t.readyState==="ended")')
    press('e')
    until('h206.tv.active && h206.tv.mode==="drive"')
    pg.click('[data-input=live]')
    until('panel.material.map.isVideoTexture && h206.tv.video.currentTime>.2')
    pg.click('[data-input=drive]')
    assert pg.evaluate('source.getTracks().every(t=>t.readyState==="ended")')
    pg.evaluate('clearInterval(testFrames)')
    print('Live input continued until power off or input change', flush=True)
    if online:
        pg.click('[data-input=clips]')
        for i in range(5):
            if i: pg.click('#next')
            until('panel.material.map?.isVideoTexture && h206.tv.video?.currentTime>3.1')
            pg.evaluate('h206.tv.video.currentTime=9')
            until('!h206.tv.video.seeking && h206.tv.video.currentTime>9.4')
            print(pg.locator('#clip-title').text_content(), pg.evaluate('[h206.tv.video.videoWidth,h206.tv.video.videoHeight,h206.tv.video.currentTime]'), flush=True)
            snap('clip'+str(i))
        press('Space')
        until('h206.tv.video.paused')
        pg.evaluate('window.leftAt=h206.tv.video.currentTime')
        put_down('clips')
        pick_up('clips')
        assert pg.evaluate('h206.tv.video.paused && h206.tv.video.currentTime===leftAt')
        press('Space')
        until('!h206.tv.video.paused')
        put_down('clips', 'e')
        pg.evaluate('h206.tv.video.currentTime=h206.tv.video.duration-.4')
        until('document.querySelector("#clip-title").textContent.includes("1 / 5") && h206.tv.video?.currentTime>4')
        assert pg.evaluate('!h206.tv.active && panel.userData.powered')
        snap('broadcast')
        # Walk through the kitchen aisle to the window, beyond the old
        # automatic shutoff distance, then come back to the same controller.
        pg.evaluate('window.signal=panel.material.map; window.leftAt=h206.tv.video.currentTime')
        for key, goal in [('a','z<1.04'), ('s','x<.9'), ('w','x>4.48'), ('d','z>3.82')]:
            pg.keyboard.down(key)
            until('h206.walker.' + goal)
            pg.keyboard.up(key)
            if key=='s':
                assert pg.evaluate('h206.cam.position.distanceTo(panel.getWorldPosition(h206.cam.position.clone()))>5.2')
                assert pg.evaluate('panel.material.map===signal && signal.image.currentTime>leftAt+1')
        until('!hint.hidden && hint.innerText.includes("Pick up controller")')
        pick_up('clips')
        assert pg.evaluate('!h206.tv.video.paused && h206.tv.video.currentTime>leftAt+2')
        print('GTA TV kept pause, advanced clips and played across the suite', flush=True)
        press('1')
        assert pg.evaluate('h206.tv.video===null')
    put_down('drive', 'e')
    pick_up('drive')
    assert pg.evaluate('h206.tv.video===null && signal.isRenderTargetTexture')
    power_off()
    validate(pg)
    pg.close()
    print('Restored pads, TV reflection and walking controls', flush=True)

if __name__ == '__main__':
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--online',action='store_true')
    opts=parser.parse_args()
    out=Path('private/qa/suite-tv')
    out.mkdir(parents=True,exist_ok=True)
    with sync_playwright() as p:
        browser=launch(p)
        try: check(browser,out,opts.online)
        finally: browser.close()
