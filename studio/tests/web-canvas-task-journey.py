"""Built Web task center -> read-only transient source -> editable non-invokable review graph."""
import json,os,pathlib,re,subprocess
from playwright.sync_api import sync_playwright,expect
ROOT=pathlib.Path(__file__).resolve().parents[2]
OP='11111111-2222-4333-8444-555555555555'
def context(browser,origin,width,route):
    ctx=browser.new_context(viewport={'width':width,'height':844},reduced_motion='reduce',accept_downloads=True)
    external,writes,errors,queries=[],[],[],[]
    def gate(req):
        url=req.request.url
        if not url.startswith(origin+'/'):
            external.append(url);return req.abort()
        if req.request.method!='GET':
            writes.append(req.request.method+' '+url);return req.abort()
        if '/studio/api/' in url:queries.append(url)
        return req.continue_()
    ctx.route('**/*',gate)
    page=ctx.new_page();page.on('pageerror',lambda e:errors.append(str(e)));page.goto(origin+'/#/'+route)
    def finish():
        assert not external and not writes and not errors,(external,writes,errors);ctx.close()
    return page,queries,finish
def export_graph(page):
    with page.expect_download() as result:page.get_by_role('button',name='导出画布',exact=True).click()
    return pathlib.Path(result.value.path()).read_text()
def verify_graph(page):
    expect(page.get_by_label('节点标题')).to_have_count(3)
    expect(page.get_by_label('节点运行方式').nth(1)).to_have_value('model')
    runner=page.get_by_role('region',name='本机工作流执行')
    runner.get_by_role('button',name='运行当前画布').click()
    expect(runner.get_by_role('heading',name='未命名画布 · 部分未完成')).to_be_visible()
    rows=runner.locator('[aria-label="运行结果"] li')
    expect(rows.nth(1)).to_contain_text('待授权')
    expect(rows.nth(2)).to_contain_text('未执行')
def account(browser,origin,width):
    page,queries,finish=context(browser,origin,width,'tasks')
    panel=page.get_by_role('region',name='本站已有任务')
    expect(panel.get_by_role('button',name='读取可查回执的分组')).to_be_visible()
    assert not queries
    panel.get_by_role('button',name='读取可查回执的分组').click()
    panel.get_by_label('回执原创建分组').select_option('8')
    panel.get_by_label('已有操作号').fill(OP)
    panel.get_by_role('button',name='手动查询原操作回执').click()
    expect(panel.get_by_text('这不是上游明确拒绝',exact=False)).to_be_visible()
    expect(panel.get_by_role('button',name='将已读取原回执带到画布核对')).to_have_count(0)
    panel.get_by_label('回执原创建分组').select_option('7')
    panel.get_by_label('已有操作号').fill(OP)
    page.wait_for_timeout(1100)
    panel.get_by_role('button',name='手动查询原操作回执').click()
    expect(panel.get_by_text('0.37500001 USD',exact=False)).to_be_visible()
    assert 'private-fixture-omit' not in panel.inner_text()
    before=len(queries)
    panel.get_by_role('button',name='将已读取原回执带到画布核对').click()
    card=page.get_by_role('region',name='任务来源核对卡')
    expect(card.get_by_role('heading',name='本站已读取原操作（只读核对卡）')).to_be_visible()
    expect(card).to_contain_text(OP);expect(card).to_contain_text('Fixture group 7 · #7')
    expect(card).to_contain_text('doubao-seedance-2.0-fast · 15 秒 · 720p');expect(card).to_contain_text('本地待核对')
    assert '0.37500001' not in card.inner_text() and 'video_proxy_' not in card.inner_text()
    expect(page.get_by_label('节点标题')).to_have_count(0)
    card.get_by_role('button',name='追加可编辑任务核对工作流').click()
    verify_graph(page)
    expect(page.get_by_label('节点文稿').nth(1)).to_have_value(re.compile('原请求规格：15 秒 · 720p'))
    raw=export_graph(page)
    for secret in [OP,'video_proxy_','0.37500001','Fixture group 7','private-fixture-omit']:
        assert secret not in raw,secret
    page.get_by_role('button',name='保存本机版本').click();expect(page.get_by_role('heading',name='本机版本 1/5')).to_be_visible()
    assert page.evaluate("document.documentElement.scrollWidth <= window.innerWidth+2")
    page.evaluate("window.dispatchEvent(new Event('offline'))")
    expect(card).to_have_count(0);expect(page.get_by_label('节点标题')).to_have_count(3)
    page.reload();expect(page.get_by_label('节点标题')).to_have_count(3);expect(card).to_have_count(0)
    assert len(queries)==before and sum('/tasks/receipt' in q for q in queries)==2
    assert OP not in page.evaluate("JSON.stringify({...localStorage})+JSON.stringify({...sessionStorage})")
    finish();print('PASS',width,'authorized task: wrong-group 404 has no handoff; exact successful source card; independent gated graph; exported/versioned data excludes receipt identity and monetary data; offline/reload clears card')
def demo(browser,origin,width):
    page,queries,finish=context(browser,origin,width,'create')
    page.get_by_role('button',name='开启本机演示目录').click()
    page.get_by_label('创作厂商').select_option('Studio 本地示例')
    page.get_by_label('创作模型').select_option('demo-image-layout')
    page.get_by_label('创作提示词').fill('原创本机演示文字')
    page.get_by_role('button',name='进入生成确认').click()
    page.get_by_role('button',name='确认本机演示').click()
    panel=page.get_by_role('region',name='演示任务')
    panel.get_by_role('button',name='模拟接单',exact=True).click();panel.get_by_role('button',name='模拟完成',exact=True).click()
    panel.locator('li button').first.click()
    receipt=panel.locator('.kw-receipt pre').inner_text()
    demo_id=re.search(r'操作号：([a-f0-9-]{36})',receipt).group(1)
    panel.get_by_role('button',name='将演示记录带到画布核对').click()
    card=page.get_by_role('region',name='任务来源核对卡')
    expect(card.get_by_role('heading',name='本机演示来源（非真实任务）')).to_be_visible()
    expect(card).to_contain_text('演示编号（非真实操作号）');expect(card).to_contain_text(demo_id);expect(card).to_contain_text('演示已完成')
    card.get_by_label('也带入去除引用编号后的演示文稿',exact=False).check()
    card.get_by_role('button',name='追加可编辑任务核对工作流').click()
    expect(page.get_by_label('节点文稿').first).to_have_value('原创本机演示文字')
    verify_graph(page);raw=export_graph(page)
    assert demo_id not in raw and '本机演示模型' in raw
    assert page.evaluate("document.documentElement.scrollWidth <= window.innerWidth+2")
    page.get_by_role('button',name='保存本机版本').click();expect(page.get_by_role('heading',name='本机版本 1/5')).to_be_visible()
    page.goto(origin+'/#/home');page.goto(origin+'/#/canvas')
    expect(page.get_by_label('节点标题')).to_have_count(3);expect(card).to_have_count(0)
    assert not any('/tasks/receipt' in q or '/catalog/quote' in q for q in queries)
    finish();print('PASS',width,'actual demonstration: distinct non-real source, explicitly copied ordinary text, gated graph and export no demo operation identifier; route clears source')
if __name__=='__main__':
    proc=subprocess.Popen(['node',str(ROOT/'studio/tests/web-canvas-task-browser-fixture.cjs')],cwd=ROOT,stdout=subprocess.PIPE,text=True)
    try:
        origin=proc.stdout.readline().strip();assert origin.startswith('http://127.0.0.1:'),origin
        with sync_playwright() as p:
            browser=p.chromium.launch(executable_path=os.getenv('STUDIO_BROWSER','/usr/bin/chromium'),headless=True)
            try:
                for w in (1280,390):account(browser,origin,w);demo(browser,origin,w)
            finally:browser.close()
    finally:proc.terminate();proc.wait(timeout=10)
