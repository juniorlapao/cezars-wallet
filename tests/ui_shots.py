import sys, threading, http.server, socketserver, functools, json
from playwright.sync_api import sync_playwright
ROOT='/home/claude/cezars-wallet/app/src/main/assets/www'
H=functools.partial(http.server.SimpleHTTPRequestHandler, directory=ROOT)
H.log_message=lambda *a,**k:None
srv=socketserver.TCPServer(('127.0.0.1',0),H); port=srv.server_address[1]
threading.Thread(target=srv.serve_forever,daemon=True).start()
errs=[]
with sync_playwright() as p:
    b=p.chromium.launch()
    for theme in ['light','dark']:
        ctx=b.new_context(viewport={'width':412,'height':900},device_scale_factor=1,color_scheme=theme)
        pg=ctx.new_page()
        pg.on('pageerror',lambda e:errs.append(str(e)))
        pg.on('console',lambda m:errs.append(m.text) if m.type=='error' else None)
        pg.goto(f'http://127.0.0.1:{port}/index.html'); pg.wait_for_timeout(400)
        pg.screenshot(path=f'/tmp/shots/{theme}-0welcome.png')
        pg.click('[data-act=load-sample]'); pg.wait_for_timeout(900)
        pg.screenshot(path=f'/tmp/shots/{theme}-1overview.png',full_page=True)
        for i,v in enumerate(['transactions','budgets','insights','more']):
            pg.click(f'nav [data-view={v}]'); pg.wait_for_timeout(500)
            pg.screenshot(path=f'/tmp/shots/{theme}-{i+2}{v}.png',full_page=True)
        if theme=='light':
            pg.click('nav [data-view=transactions]'); pg.click('[data-act=tx]'); pg.wait_for_timeout(300)
            pg.screenshot(path='/tmp/shots/light-sheet.png')
            pg.click('.backdrop',position={'x':10,'y':10})
            pg.click('[data-act=add-tx]'); pg.fill('[name=amount]','12.50'); pg.fill('[name=merchant]','Test Cafe'); pg.click('form [type=submit]'); pg.wait_for_timeout(300)
            n=pg.evaluate('__walletDebug.state().tx.filter(t=>t.merchant=="Test Cafe").length'); print('added',n)
            pg.click('nav [data-view=insights]'); pg.fill('#askq','how much on groceries this month'); pg.press('#askq','Enter'); pg.wait_for_timeout(300)
            print(pg.inner_text('.notice.good, .notice.warn')[:200])
        ctx.close()
    b.close()
print('ERRORS',errs)
