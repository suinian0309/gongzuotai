"""Built Studio entry point; optional QA only: Python Playwright, local Chromium, no external service."""
import functools, http.server, json, os, pathlib, threading
from playwright.sync_api import sync_playwright, expect

ROOT = pathlib.Path(__file__).resolve().parents[2]
class Files(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *args): pass

def inspect(width, browser, origin):
    context = browser.new_context(viewport={"width": width, "height": 844}, reduced_motion="reduce")
    page = context.new_page()
    external, writes, errors = [], [], []
    def route(req):
        method, url = req.request.method, req.request.url
        if not url.startswith(origin + "/"):
            external.append(url); return req.abort()
        if method != 'GET':
            writes.append(method); return req.abort()
        if '/studio/api/' in url:
            return req.fulfill(status=501, content_type='application/json', body='{"version":1,"state":"unavailable"}')
        return req.continue_()
    context.route('**/*', route)
    page.on('pageerror', lambda err: errors.append(str(err)))
    page.goto(origin + '/#/create')
    draft = '原创蓝色折纸\n放在白纸上'
    page.get_by_role('textbox', name='创作提示词', exact=True).fill(draft)
    page.get_by_role('button', name='将当前文稿带到画布').click()
    page.get_by_role('button', name='用创作台草稿追加工作流').click()
    expect(page.get_by_label('节点文稿', exact=True).first).to_have_value(draft)
    runner=page.get_by_role('region',name='本机工作流执行')
    runner.get_by_role('checkbox').check()
    runner.get_by_role('button',name='运行当前画布').click()
    expect(runner.get_by_role('heading',name='未命名画布 · 已完成')).to_be_visible()
    result=runner.locator('[aria-label="运行结果"] li').last
    result.locator('summary').click()
    expect(result.locator('pre')).to_have_text('• 原创蓝色折纸\n• 放在白纸上')
    expect(runner).to_be_visible()
    assert page.evaluate("document.documentElement.scrollWidth <= window.innerWidth + 2")
    result.get_by_role('button',name='将步骤输出带入创作').click()
    expect(page.get_by_role('textbox',name='创作提示词',exact=True)).to_have_value('• 原创蓝色折纸\n• 放在白纸上')
    page.goto(origin + '/#/canvas');page.reload()
    runner=page.get_by_role('region',name='本机工作流执行')
    runner.get_by_role('button',name='查看本机运行记录').click()
    runner.get_by_role('button',name='打开运行记录').click()
    expect(runner.get_by_role('heading',name='未命名画布 · 已完成')).to_be_visible()
    result=runner.locator('[aria-label="运行结果"] li').last
    result.locator('summary').click()
    expect(result.locator('pre')).to_have_text('• 原创蓝色折纸\n• 放在白纸上')
    # A local model gate blocks descendants but leaves independent paths runnable.
    page.get_by_role('button',name='添加模板').click()
    page.get_by_label('节点运行方式').nth(1).select_option('model')
    runner.get_by_role('button',name='运行当前画布').click()
    expect(runner.get_by_role('heading',name='未命名画布 · 部分未完成')).to_be_visible()
    assert '待授权' in runner.locator('[aria-label="运行结果"] li').nth(1).inner_text()
    assert '未执行' in runner.locator('[aria-label="运行结果"] li').nth(2).inner_text()
    page.get_by_role('button',name='保存本机版本').click()
    expect(page.get_by_role('heading',name='本机版本 1/5')).to_be_visible()
    page.reload()
    expect(page.get_by_label('节点运行方式').nth(1)).to_have_value('model')
    nodes=page.get_by_label('起点节点').locator('option').evaluate_all('(xs)=>xs.slice(1).map(x=>x.value)')
    page.get_by_label('起点节点').select_option(nodes[-1]);page.get_by_label('终点节点').select_option(nodes[0])
    page.get_by_role('button',name='连接节点').click()
    runner.get_by_role('button',name='运行当前画布').click()
    expect(runner.get_by_role('alert')).to_contain_text('循环')
    page.get_by_role('button',name='撤销 (',exact=False).click()
    # Cancel through the same DOM controls during the yielded running step.
    page.evaluate("""async()=>{const section=document.querySelector('[aria-label="本机工作流执行"]');const button=s=>[...section.querySelectorAll('button')].find(b=>b.textContent===s);button('运行当前画布').click();await new Promise(resolve=>setTimeout(resolve,0));button('取消本次运行').click()}""")
    expect(runner.get_by_role('heading',name='未命名画布 · 已取消')).to_be_visible()
    assert not external and not writes and not errors, (external,writes,errors)
    context.close()
    print('PASS',width,'creator -> editable graph -> local transform -> output, reload saved run, grant gate and dependant skip; version keeps action; no external calls or writes')

if __name__ == '__main__':
    handler=functools.partial(Files,directory=str(ROOT/'.artifacts/web'))
    with http.server.ThreadingHTTPServer(('127.0.0.1',0),handler) as server, sync_playwright() as p:
        threading.Thread(target=server.serve_forever,daemon=True).start()
        chromium=p.chromium.launch(executable_path=os.getenv('STUDIO_BROWSER','/usr/bin/chromium'),headless=True)
        try:
            for width in [1280,390]: inspect(width,chromium,'http://127.0.0.1:'+str(server.server_port))
        finally:
            chromium.close();server.shutdown()
