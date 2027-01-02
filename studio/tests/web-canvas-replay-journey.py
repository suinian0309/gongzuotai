"""Actual built Web path: targeted execution and explicit current-draft retry; offline QA only."""
import functools, http.server, json, os, pathlib, threading
from playwright.sync_api import sync_playwright, expect

ROOT=pathlib.Path(__file__).resolve().parents[2]
class Files(http.server.SimpleHTTPRequestHandler):
    def log_message(self,*args): pass

def inspect(width,browser,origin):
    context=browser.new_context(viewport={"width":width,"height":844},reduced_motion="reduce")
    page=context.new_page()
    external,writes,errors=[],[],[]
    def route(req):
        method,url=req.request.method,req.request.url
        if not url.startswith(origin+"/"):
            external.append(url);return req.abort()
        if method!='GET':
            writes.append(method);return req.abort()
        if '/studio/api/' in url:
            return req.fulfill(status=501,content_type='application/json',body='{"version":1,"state":"unavailable"}')
        return req.continue_()
    context.route('**/*',route)
    page.on('pageerror',lambda err:errors.append(str(err)))
    page.goto(origin+'/#/canvas')
    node=lambda id,title,text,x,y,action='gather':{"id":id,"title":title,"text":text,"position":{"x":x,"y":y},"kind":"text","width":250,"height":180,"action":action}
    graph={"format":"kejicode.canvas","version":1,"title":"定向流程",
           "nodes":[node('seed','原始文字','x'*32768,30,30),
                    node('fix','待修整理','补句',330,30,'outline'),
                    node('after','下游节点','下游不执行',630,30),
                    node('independent','无关分支','另一支',30,260),
                    node('model','生成待授权','不要调用',330,260,'model')],
           "edges":[{"id":"e1","source":"seed","target":"fix"},{"id":"e2","source":"fix","target":"after"}],
           "viewport":{"x":0,"y":0,"zoom":0.4}}
    page.get_by_label('选择画布包').set_input_files({"name":"local-fixture.json","mimeType":"application/json","buffer":json.dumps(graph,ensure_ascii=False).encode()})
    page.get_by_role('button',name='确认导入画布').click()
    expect(page.get_by_label('画布名称')).to_have_value('定向流程')
    page.get_by_role('button',name='保存本机版本').click()
    expect(page.get_by_role('heading',name='本机版本 1/5')).to_be_visible()
    runner=page.get_by_role('region',name='本机工作流执行')
    runner.get_by_role('checkbox').check()
    runner.get_by_label('局部运行目标').select_option('fix')
    runner.get_by_role('button',name='运行目标及前序').click()
    expect(runner.get_by_role('heading',name='定向流程 · 部分未完成')).to_be_visible()
    results=runner.locator('[aria-label="运行结果"] li')
    expect(results).to_have_count(2)
    expect(results.nth(1)).to_contain_text('超过本机文字输出上限')
    expect(runner.locator('[aria-label="运行结果"]')).to_contain_text('局部执行：待修整理')
    # A model target never starts; previous receipt remains visible.
    runner.get_by_label('局部运行目标').select_option('model')
    runner.get_by_role('button',name='运行目标及前序').click()
    expect(runner.get_by_role('alert')).to_contain_text('包含待授权模型')
    expect(results).to_have_count(2)
    expect(runner.get_by_role('heading',name='定向流程 · 部分未完成')).to_be_visible()
    # Recover the actual failed record; edit current predecessor in the real graph.
    page.reload()
    expect(page.get_by_label('画布名称')).to_have_value('定向流程')
    runner=page.get_by_role('region',name='本机工作流执行')
    runner.get_by_role('button',name='查看本机运行记录').click()
    old=runner.locator('[aria-label="本机运行记录"] .ks-canvas-version-row')
    expect(old).to_have_count(1)
    old.first.get_by_role('button',name='打开运行记录').click()
    expect(runner.get_by_role('heading',name='定向流程 · 部分未完成')).to_be_visible()
    page.get_by_label('节点文稿').first.fill('修正后的本机稿')
    retry=runner.get_by_role('button',name='重试此失败步骤')
    page.once('dialog',lambda dialog:dialog.dismiss())
    retry.click()
    expect(old).to_have_count(1)
    expect(runner.get_by_role('heading',name='定向流程 · 部分未完成')).to_be_visible()
    runner.get_by_role('checkbox').check()
    page.once('dialog',lambda dialog:dialog.accept())
    retry.click()
    expect(runner.get_by_role('heading',name='定向流程 · 已完成')).to_be_visible()
    expect(old).to_have_count(2)
    results=runner.locator('[aria-label="运行结果"] li')
    expect(results).to_have_count(2)
    results.last.locator('summary').click()
    expect(results.last.locator('pre')).to_have_text('• 修正后的本机稿\n• 补句')
    expect(runner.locator('[aria-label="运行结果"]')).to_contain_text('原运行编号：')
    assert page.evaluate("document.documentElement.scrollWidth <= window.innerWidth + 2")
    # Reload preserves the separate receipts and distinguishes their scopes.
    page.reload()
    runner=page.get_by_role('region',name='本机工作流执行')
    runner.get_by_role('button',name='查看本机运行记录').click()
    history=runner.locator('[aria-label="本机运行记录"] .ks-canvas-version-row')
    expect(history).to_have_count(2)
    history.first.get_by_role('button',name='打开运行记录').click()
    expect(runner.get_by_role('heading',name='定向流程 · 已完成')).to_be_visible()
    expect(runner.locator('[aria-label="运行结果"]')).to_contain_text('失败重试：待修整理')
    history.last.get_by_role('button',name='打开运行记录').click()
    expect(runner.get_by_role('heading',name='定向流程 · 部分未完成')).to_be_visible()
    # Controlled legacy/incomplete receipt fixture to isolate recovery semantics. Never trigger a run.
    page.evaluate("""async()=>{
      const db=await new Promise((resolve,reject)=>{const req=indexedDB.open('kejicode-studio-canvas-runs-v1',1);req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error)});
      const tx=db.transaction('runs','readwrite');tx.objectStore('runs').add({format:'kejicode.canvas.run',version:1,id:'legacy-fixture',title:'未完结本机快照',startedAt:Date.now()+100,updatedAt:Date.now(),state:'running',steps:[{id:'seed',title:'活动步骤',action:'gather',parents:[],state:'running',note:'本机处理中'},{id:'fix',title:'等待步骤',action:'outline',parents:['seed'],state:'pending',note:'等待'}]});
      await new Promise((resolve,reject)=>{tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error)});db.close()
    }""")
    page.reload()
    runner=page.get_by_role('region',name='本机工作流执行')
    runner.get_by_role('button',name='查看本机运行记录').click()
    runner.locator('[aria-label="本机运行记录"] .ks-canvas-version-row').first.get_by_role('button',name='打开运行记录').click()
    expect(runner.get_by_role('heading',name='未完结本机快照 · 未完结快照')).to_be_visible()
    expect(runner.locator('[aria-label="运行结果"] li').first).to_contain_text('结果未确认')
    expect(runner.locator('[aria-label="运行结果"] li').last).to_contain_text('未执行')
    expect(runner.get_by_role('button',name='重试此失败步骤')).to_have_count(0)
    assert not external and not writes and not errors,(external,writes,errors)
    context.close()
    print('PASS',width,'exact scope; preserved model-gate receipt; edited local retry with new receipt; recover two records; incomplete separate states; no network/write/errors')

if __name__=='__main__':
    handler=functools.partial(Files,directory=str(ROOT/'.artifacts/web'))
    with http.server.ThreadingHTTPServer(('127.0.0.1',0),handler) as server,sync_playwright() as p:
        threading.Thread(target=server.serve_forever,daemon=True).start()
        browser=p.chromium.launch(executable_path=os.getenv('STUDIO_BROWSER','/usr/bin/chromium'),headless=True)
        try:
            for width in (1280,390):inspect(width,browser,'http://127.0.0.1:'+str(server.server_port))
        finally:
            browser.close();server.shutdown()
