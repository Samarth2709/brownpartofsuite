"""Check Poppy's keyboard and touch interactions in the built walkthrough."""
from pathlib import Path

from capture import base, launch, load, shot, sync_playwright, validate


def until(page, condition):
    page.wait_for_function('() => ' + condition, timeout=12000)


def desktop(browser, out):
    page = load(browser, '?inspect&cold', 1440, 810)
    page.evaluate("document.body.classList.remove('clean')")
    page.select_option('#shots', 'poppy')
    page.click('#enter')
    page.wait_for_selector('#carry')
    assert 'Pet Poppy' in page.inner_text('#hint')
    page.keyboard.press('e')
    assert not page.evaluate('h206.life.cat.held')
    shot(out / 'meet.png', page)

    # Follow the original cat in world space through both animations.
    page.evaluate('''() => {
        window.poppy=h206.life.cat.root
        window.arms=h206.life.root.getObjectByName('Cradling Poppy')
    }''')
    page.keyboard.press('f')
    until(page, 'h206.life.cat.held && h206.life.cat.carryWeight > .99')
    assert page.evaluate('arms.visible')
    shot(out / 'lift.png', page)

    def move(key, condition):
        page.keyboard.down(key)
        try:
            until(page, condition)
        finally:
            page.keyboard.up(key)

    # Back away from the scratcher into the kitchen aisle, then turn toward
    # the rug. Verify that Poppy travelled with the visitor.
    page.evaluate('window.before=poppy.position.clone()')
    move('s', 'h206.walker.distance > .7')
    move('ArrowRight', 'h206.walker.yaw < -3.18')
    if page.evaluate('h206.walker.pitch < -.3'):
        move('ArrowUp', 'h206.walker.pitch >= -.3')
    until(page, 'h206.cam.position.y > 1.5 && poppy.position.y > .7')
    assert page.evaluate('''poppy === h206.life.cat.root && h206.life.cat.held &&
        poppy.position.distanceTo(before) > .55 &&
        poppy.position.distanceTo(h206.cam.position) < 1''')
    shot(out / 'carrying.png', page)

    page.keyboard.press('f')
    until(page, '!h206.life.cat.held && h206.life.cat.carryWeight < .01 && poppy.position.y < .06')
    assert page.evaluate('''!arms.visible && Math.abs(h206.ground(...poppy.position.toArray()) - poppy.position.y) < .06 &&
        Math.hypot(poppy.position.x-h206.walker.x,poppy.position.z-h206.walker.z) < 1.04''')
    if not page.evaluate('h206.life.cat.inReach(h206.cam)'):
        move('ArrowDown', 'h206.life.cat.inReach(h206.cam)')
    page.wait_for_selector('#carry')
    shot(out / 'landed.png', page)
    page.keyboard.press('f')
    until(page, 'h206.life.cat.held && h206.life.cat.carryWeight > .99')
    page.keyboard.press('r')
    until(page, '!h206.life.cat.held && !h206.life.cat.carryWeight && poppy.position.y < .06 && !arms.visible')
    assert page.locator('#carry').is_hidden()
    validate(page)
    page.close()
    print('Pet, lift, walk, turn, set down, pick up again and reset passed', flush=True)


def touch(browser, out):
    page = browser.new_page(viewport={'width': 390, 'height': 844}, has_touch=True)
    page.render_errors = []
    page.on('pageerror', lambda error: page.render_errors.append(str(error)))
    page.goto(base + '?inspect&cold&view=poppy')
    page.wait_for_selector('html[data-ready=true]', state='attached', timeout=120000)
    page.evaluate("document.body.classList.remove('clean')")
    page.tap('#enter')
    page.tap('#carry')
    until(page, 'h206.life.cat.held && h206.life.cat.carryWeight > .99')
    shot(out / 'touch.png', page)
    page.set_viewport_size({'width': 844, 'height': 390})
    shot(out / 'landscape.png', page)
    page.tap('#carry')
    until(page, '!h206.life.cat.held && h206.life.cat.carryWeight < .01 && h206.life.cat.root.position.y < .06')
    page.tap('#carry')
    until(page, 'h206.life.cat.held && h206.life.cat.carryWeight > .99')
    # The east wall is at x=6. Approach it head on, then try to set
    # Poppy down in the blocked space between it and the scratcher.
    page.keyboard.down('w')
    until(page, 'h206.walker.x > 5.8')
    page.keyboard.up('w')
    page.wait_for_timeout(300)
    assert page.evaluate('h206.life.cat.root.position.x < 5.88 && h206.cam.position.x < 5.6')
    page.tap('#carry')
    until(page, 'h206.life.cat.held && document.querySelector("#carry").innerText.includes("clear floor")')
    shot(out / 'wall.png', page)
    validate(page)
    page.close()
    print('Touch pickup, set-down, wall clearance and blocked placement passed', flush=True)


if __name__ == '__main__':
    out = Path('private/qa/carry')
    out.mkdir(parents=True, exist_ok=True)
    with sync_playwright() as p:
        browser = launch(p)
        try:
            desktop(browser, out)
            touch(browser, out)
        finally:
            browser.close()
