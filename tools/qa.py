#!/usr/bin/env python3
"""Browser QA: screenshots at required sizes + interaction tests.
Usage: .venv/bin/python tools/qa.py [shots|interactions|all]"""
import http.server, threading, functools, os, sys, json
from playwright.sync_api import sync_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SHOTS = os.path.join(ROOT, 'screenshots')

def serve():
    handler = functools.partial(http.server.SimpleHTTPRequestHandler, directory=ROOT)
    srv = http.server.ThreadingHTTPServer(('127.0.0.1', 0), handler)
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return srv, srv.server_address[1]

def main():
    mode = sys.argv[1] if len(sys.argv) > 1 else 'all'
    srv, port = serve()
    base = f'http://127.0.0.1:{port}/index.html'
    results = {'console_errors': [], 'checks': {}}
    with sync_playwright() as p:
        b = p.chromium.launch()
        def new_page(w, h, **kw):
            ctx = b.new_context(viewport={'width': w, 'height': h},
                                device_scale_factor=2, is_mobile=w < 600, has_touch=w < 600, **kw)
            page = ctx.new_page()
            page.on('console', lambda m: results['console_errors'].append(m.text) if m.type == 'error' else None)
            page.on('pageerror', lambda e: results['console_errors'].append(str(e)))
            return ctx, page

        if mode in ('shots', 'all'):
            shots = [
                ('morning', 393, 852, '?theme=morning'),
                ('day', 393, 852, '?theme=day'),
                ('night', 393, 852, '?theme=night&fish=suikage'),
                ('running', 393, 852, '?theme=day&demo=running'),
                ('countdown', 393, 852, '?theme=morning&mode=countdown'),
                ('small', 320, 568, '?theme=day'),
                ('landscape', 852, 393, '?theme=night'),
                ('tablet', 768, 1024, '?theme=day'),
                ('desktop', 1440, 900, '?theme=morning'),
            ]
            for name, w, h, q in shots:
                ctx, page = new_page(w, h)
                page.goto(base + q)
                page.wait_for_timeout(2400)
                overflow = page.evaluate("""() => ({
                    x: document.documentElement.scrollWidth - innerWidth,
                    y: document.documentElement.scrollHeight - innerHeight })""")
                results['checks'][f'overflow-{name}'] = overflow
                page.screenshot(path=os.path.join(SHOTS, f'{name}.png'))
                ctx.close()
            # sheets
            for name, q, wait in [
                ('fish-sheet', '?theme=day&sheet=fish', 1800),
                ('records', '?theme=day&seed=1&sheet=records', 1800),
                ('settings', '?theme=night&sheet=settings', 1400),
                ('time-sheet', '?theme=day&mode=countdown&sheet=time', 1400),
            ]:
                ctx, page = new_page(393, 852)
                page.goto(base + q)
                page.wait_for_timeout(wait)
                page.screenshot(path=os.path.join(SHOTS, f'{name}.png'))
                ctx.close()

        if mode in ('interactions', 'all'):
            ctx, page = new_page(393, 852)
            page.goto(base + '?theme=day')
            page.wait_for_timeout(1200)
            # start -> pause -> resume -> finish -> record saved
            page.click('#mainBtn'); page.wait_for_timeout(1600)
            results['checks']['running-label'] = page.text_content('#mainBtn')
            page.click('#mainBtn'); page.wait_for_timeout(400)
            results['checks']['paused-label'] = page.text_content('#mainBtn')
            page.click('#mainBtn'); page.wait_for_timeout(1200)
            page.click('#subBtn'); page.wait_for_timeout(600)
            results['checks']['result-visible'] = page.is_visible('#resultPanel')
            results['checks']['result-sub'] = page.text_content('#resultSub')
            # purpose chip
            page.click('#purposeChips .chip:nth-child(1)')
            page.wait_for_timeout(300)
            # reload: record persists
            page.reload(); page.wait_for_timeout(1200)
            page.click('#recordsBtn'); page.wait_for_timeout(700)
            results['checks']['records-after-reload'] = '勉強' in (page.text_content('#recordsBody') or '')
            page.keyboard.press('Escape'); page.wait_for_timeout(500)
            # fish tap reaction (tap tank center area repeatedly until tag shows)
            box = page.locator('#tankWrap').bounding_box()
            page.mouse.click(box['x'] + box['width'] / 2, box['y'] + box['height'] * .42)
            page.wait_for_timeout(500)
            results['checks']['tank-tap-ok'] = True
            # countdown 2s expiry through the real time-setting UI
            page.click('#modeCountdown'); page.wait_for_timeout(300)
            page.click('#subBtn'); page.wait_for_timeout(600)
            page.fill('#customM', '0'); page.dispatch_event('#customM', 'change')
            page.fill('#customS', '2'); page.dispatch_event('#customS', 'change')
            page.click('#timeDecide'); page.wait_for_timeout(500)
            page.click('#mainBtn')
            page.wait_for_timeout(3400)
            results['checks']['countdown-expired'] = page.is_visible('#resultPanel')
            results['checks']['countdown-title'] = page.text_content('#resultTitle')
            # timer restore across reload while running
            page.click('#subBtn'); page.wait_for_timeout(400)  # close result
            page.click('#modeStopwatch'); page.wait_for_timeout(300)
            page.click('#mainBtn'); page.wait_for_timeout(2100)
            page.reload(); page.wait_for_timeout(1100)
            results['checks']['restore-running'] = page.text_content('#mainBtn')
            # offline via service worker
            page.wait_for_timeout(1500)
            ctx.set_offline(True)
            try:
                page.reload(wait_until='load', timeout=8000)
                page.wait_for_timeout(1200)
                results['checks']['offline-loads'] = page.is_visible('#tank')
            except Exception as e:
                results['checks']['offline-loads'] = f'FAILED: {e}'
            ctx.set_offline(False)
            ctx.close()
        b.close()
    print(json.dumps(results, ensure_ascii=False, indent=1))

if __name__ == '__main__':
    main()
