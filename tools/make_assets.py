#!/usr/bin/env python3
"""Generate PWA icons + fish sprite sheet from the actual in-app pixel art."""
import base64, http.server, threading, functools, os, sys
from playwright.sync_api import sync_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

def serve():
    handler = functools.partial(http.server.SimpleHTTPRequestHandler, directory=ROOT)
    srv = http.server.ThreadingHTTPServer(('127.0.0.1', 0), handler)
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return srv, srv.server_address[1]

ICON_JS = """
([size, maskable]) => {
  const L = 128, cv = document.createElement('canvas');
  cv.width = L; cv.height = L;
  const ctx = cv.getContext('2d'); ctx.imageSmoothingEnabled = false;
  // deep blue-green water, pixel bands
  const bands = ['#2b7f96','#22748c','#1a6880','#145a72','#0f4c63','#0b3f55'];
  bands.forEach((c,i)=>{ ctx.fillStyle=c; ctx.fillRect(0, Math.floor(i*L/6), L, Math.ceil(L/6)); });
  // dither sparkle
  ctx.fillStyle='rgba(255,255,255,.10)';
  for(let i=0;i<130;i++){ ctx.fillRect((i*37)%L,(i*53)%L,1,1); }
  // light rays
  ctx.fillStyle='rgba(228,250,244,.13)';
  [[18,16],[58,22],[96,13]].forEach(([x,w])=>{
    ctx.beginPath(); ctx.moveTo(x,0); ctx.lineTo(x+w,0);
    ctx.lineTo(x+w+26,L); ctx.lineTo(x+26,L); ctx.closePath(); ctx.fill();
  });
  // sand hint at bottom
  ctx.fillStyle='#e8d5a8';
  for(let x=0;x<L;x++){ const e=L-7+Math.round(Math.sin(x*.09)*2); ctx.fillRect(x,e,1,L-e); }
  ctx.fillStyle='#c9ab72';
  for(let i=0;i<40;i++){ ctx.fillRect((i*29)%L, L-6+((i*7)%5), 1, 1); }
  // seaweed corners
  const weed=(x,h,c)=>{ ctx.fillStyle=c;
    for(let i=0;i<h;i++){ const sway=Math.round(Math.sin(i*.22+x)*2.4*(i/h));
      ctx.fillRect(x+sway, L-6-i, 3, 1); } };
  weed(6,42,'#1c6e4a'); weed(13,30,'#2e9e6b'); weed(114,38,'#1c6e4a'); weed(121,26,'#2e9e6b');
  // goldfish (actual app renderer)
  const sp = MizutokiFish.BY_ID.medaka;
  const scale = maskable ? 0.92 : 1.12;
  MizutokiFish.drawFish(ctx, sp, L/2 + 12*scale, L/2 - 2,
    { phase: 1.15, amp: .85, scale, breath: .45 });
  // bubbles
  [[98,34,4],[108,22,3],[90,20,2]].forEach(([x,y,r])=>{
    ctx.strokeStyle='rgba(255,255,255,.9)'; ctx.lineWidth=1.4;
    ctx.beginPath(); ctx.arc(x,y,r,0,6.29); ctx.stroke();
    ctx.fillStyle='#fff'; ctx.fillRect(x-r*.4,y-r*.5,1.6,1.6);
  });
  const out = document.createElement('canvas');
  out.width = size; out.height = size;
  const octx = out.getContext('2d'); octx.imageSmoothingEnabled = false;
  octx.drawImage(cv, 0, 0, size, size);
  return out.toDataURL('image/png');
}
"""

SPRITE_JS = """
() => {
  const cols = 3, rows = 4, cw = 300, ch = 190;
  const cv = document.createElement('canvas');
  cv.width = cols*cw; cv.height = rows*ch;
  const ctx = cv.getContext('2d'); ctx.imageSmoothingEnabled = false;
  MizutokiFish.SPECIES.forEach((sp,i)=>{
    const x=(i%cols)*cw, y=Math.floor(i/cols)*ch;
    const g=ctx.createLinearGradient(0,y,0,y+ch);
    g.addColorStop(0,'#a4e9e6'); g.addColorStop(1,'#197f9f');
    ctx.fillStyle=g; ctx.fillRect(x,y,cw,ch);
    ctx.fillStyle='#f4e7c3'; ctx.fillRect(x,y+ch-18,cw,18);
    const scale=Math.min(250/(sp.len+sp.tailLen), 120/(sp.h*1.7));
    MizutokiFish.drawFish(ctx, sp, x+cw/2+sp.tailLen*scale*.3, y+ch/2-8,
      {phase:1.1+i*.7, amp:.95, scale, breath:.5});
    ctx.fillStyle='rgba(10,45,60,.85)';
    ctx.font='bold 21px sans-serif'; ctx.textAlign='center';
    ctx.fillText(sp.name, x+cw/2, y+ch-26);
  });
  return cv.toDataURL('image/png');
}
"""

def save_data_url(data_url, path):
    raw = base64.b64decode(data_url.split(',', 1)[1])
    with open(path, 'wb') as f:
        f.write(raw)
    print(path, len(raw))

def main():
    srv, port = serve()
    with sync_playwright() as p:
        b = p.chromium.launch()
        page = b.new_page(viewport={'width': 390, 'height': 844})
        errors = []
        page.on('console', lambda m: errors.append(m.text) if m.type == 'error' else None)
        page.on('pageerror', lambda e: errors.append(str(e)))
        page.goto(f'http://127.0.0.1:{port}/index.html?theme=day')
        page.wait_for_timeout(1600)
        icons = [
            ('icons/icon-1024.png', 1024, False),
            ('icons/icon-512.png', 512, False),
            ('icons/maskable-icon-512.png', 512, True),
            ('icons/icon-192.png', 192, False),
            ('icons/apple-touch-icon.png', 180, False),
            ('icons/favicon-32x32.png', 32, False),
            ('icons/favicon-16x16.png', 16, False),
        ]
        for path, size, maskable in icons:
            save_data_url(page.evaluate(ICON_JS, [size, maskable]), os.path.join(ROOT, path))
        save_data_url(page.evaluate(SPRITE_JS), os.path.join(ROOT, 'screenshots/fish-sprites.png'))
        b.close()
    # favicon.ico from PNGs
    from PIL import Image
    img = Image.open(os.path.join(ROOT, 'icons/icon-192.png'))
    img.save(os.path.join(ROOT, 'icons/favicon.ico'), sizes=[(16, 16), (32, 32), (48, 48)])
    print('favicon.ico done; console errors:', errors)

if __name__ == '__main__':
    main()
