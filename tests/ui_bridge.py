import threading, http.server, socketserver, functools, json, time
from playwright.sync_api import sync_playwright
ROOT='/home/claude/cezars-wallet/app/src/main/assets/www'
H=functools.partial(http.server.SimpleHTTPRequestHandler, directory=ROOT); H.log_message=lambda *a,**k:None
srv=socketserver.TCPServer(('127.0.0.1',0),H); port=srv.server_address[1]; threading.Thread(target=srv.serve_forever,daemon=True).start()
now=int(time.time()*1000); import datetime
d=datetime.date.today().isoformat()
ev=[{"id":"e1","source":"Google Wallet","bank":"NAB","card":"1234","merchant":"Example Airport Cafe","category":"","cents":2390,"timestamp":now,"date":d},
    {"id":"e2","source":"NAB","bank":"NAB","card":"1234","merchant":"Example Airport Cafe Sydney","category":"","cents":2390,"timestamp":now+4000,"date":d},
    {"id":"e3","source":"CommBank","bank":"CommBank","card":"","merchant":"Uber","category":"Transport","cents":4616,"timestamp":now+9000,"date":d}]
init="""
window.__calls=[];window.__events=%s;window.__vault=null;
window.Android={loadVault(){return window.__vault},saveVault(j){window.__vault=j;return true},drainEvents(){return JSON.stringify(window.__events)},
ackEvents(i){window.__calls.push(['ack',i]);window.__events=[]},setBudgetSnapshot(j){window.__calls.push(['snap',j.length])},checkBudgets(){window.__calls.push(['check'])},
captureStatus(){return JSON.stringify({listener:true,alerts:false,captured:3,last:Date.now()-60000})},securityState(){return JSON.stringify({lock:false,secure:true})},
isDark(){return false},setBars(d){window.__calls.push(['bars',d])},appVersion(){return '3.0.0'},listBackups(){return '[{"name":"wallet-2026-12-22.bin","date":"2026-12-22","size":2048}]'},
openListenerSettings(){window.__calls.push(['listener'])},setLock(b){window.__calls.push(['lock',b])},setSecure(b){window.__calls.push(['secure',b])}};
""" % json.dumps(ev)
errs=[]
with sync_playwright() as p:
    b=p.chromium.launch(); ctx=b.new_context(viewport={'width':412,'height':900}); pg=ctx.new_page()
    pg.on('pageerror',lambda e:errs.append(str(e))); pg.on('console',lambda m:errs.append(m.text) if m.type=='error' else None)
    pg.add_init_script(init); pg.goto(f'http://127.0.0.1:{port}/index.html'); pg.wait_for_timeout(600)
    st=pg.evaluate('__walletDebug.state().tx.map(t=>[t.merchant,t.amount,t.account,t.sources.join("+"),t.category])'); print(st)
    print(pg.evaluate('__calls.map(c=>c[0])'))
    pg.click('nav [data-view=more]'); pg.click('[data-sub=capture]'); pg.wait_for_timeout(300); pg.screenshot(path='/tmp/shots/capture.png',full_page=True)
    pg.click('[data-act=back]'); pg.click('[data-sub=backup]'); pg.wait_for_timeout(300); pg.screenshot(path='/tmp/shots/backup.png',full_page=True)
    pg.evaluate('window.__onBack()')
    print('onBack sub closed:', pg.evaluate('__walletDebug.ui.sub'))
    b.close()
print('ERRORS',errs)
