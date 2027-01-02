"""Built Web: post-run explicit archive, exact saved-step comparison, structural export and real workshop stage delivery."""
import functools,http.server,json,os,pathlib,threading
from playwright.sync_api import sync_playwright,expect
ROOT=pathlib.Path(__file__).resolve().parents[2]
class Files(http.server.SimpleHTTPRequestHandler):
    def log_message(self,*args):pass
def workspace(page):
    return page.evaluate("""async()=>{
      const db=await new Promise((ok,no)=>{const r=indexedDB.open('kejicode-studio-workspace',1);r.onsuccess=()=>ok(r.result);r.onerror=()=>no(r.error)});
      const tx=db.transaction('workspace','readonly'),q=tx.objectStore('workspace').get('current');
      return await new Promise((ok,no)=>{q.onsuccess=()=>{db.close();ok(q.result)};q.onerror=()=>{db.close();no(q.error)}})
    }""")
def inspect(browser,origin,width):
    ctx=browser.new_context(viewport={'width':width,'height':844},reduced_motion='reduce',accept_downloads=True)
    external,writes,errors=[],[],[]
    def gate(req):
        url=req.request.url
        if not url.startswith(origin+'/'):external.append(url);return req.abort()
        if req.request.method!='GET':writes.append(req.request.method+' '+url);return req.abort()
        if '/studio/api/' in url:return req.fulfill(status=501,content_type='application/json',body='{"version":1,"state":"unavailable"}')
        return req.continue_()
    ctx.route('**/*',gate)
    page=ctx.new_page();page.on('pageerror',lambda e:errors.append(str(e)));page.goto(origin+'/#/projects')
    page.get_by_label('工坊类型').select_option('gzh')
    page.get_by_label('项目名称',exact=True).fill('合成真实文字工坊')
    page.get_by_role('button',name='创建项目',exact=True).click()
    expect(page.get_by_label('编辑项目名称')).to_have_value('合成真实文字工坊')
    original=page.get_by_label('文章大纲提示词').input_value()
    stage=page.locator('.ks-project-stage').filter(has=page.get_by_role('heading',name='文章大纲',exact=True))
    expect(stage).to_contain_text('待处理')
    page.goto(origin+'/#/canvas')
    node=lambda id,title,text,x,action='gather':{'id':id,'title':title,'text':text,'kind':'text','position':{'x':x,'y':30},'width':250,'height':200,'action':action}
    doc={'format':'kejicode.canvas','version':1,'title':'私有本机比较图','nodes':[node('private-a','自有原文','原创第一稿',30),node('private-b','整理要点','核对正文',330,'outline')],
         'edges':[{'id':'private-edge','source':'private-a','target':'private-b'}],
         'viewport':{'x':0,'y':0,'zoom':0.7}}
    page.get_by_label('选择画布包').set_input_files({'name':'owned.json','mimeType':'application/json','buffer':json.dumps(doc,ensure_ascii=False).encode()})
    page.get_by_role('button',name='确认导入画布').click()
    expect(page.get_by_label('画布名称')).to_have_value(doc['title'])
    page.get_by_role('button',name='保存本机版本').click();expect(page.get_by_role('heading',name='本机版本 1/5')).to_be_visible()
    runner=page.get_by_role('region',name='本机工作流执行')
    runner.get_by_role('button',name='查看本机运行记录').click()
    history=runner.locator('[aria-label="本机运行记录"]')
    expect(history).to_contain_text('暂无本机存档')
    assert not runner.get_by_role('checkbox').is_checked()
    runner.get_by_role('button',name='运行当前画布').click()
    expect(runner.get_by_role('heading',name=doc['title']+' · 已完成')).to_be_visible()
    expect(history).to_contain_text('暂无本机存档')
    runner.get_by_role('button',name='将此运行结果存入本机档案').click()
    expect(runner.get_by_role('button',name='此运行已存入本机档案')).to_be_disabled()
    expect(history.locator('.ks-canvas-version-row')).to_have_count(1)
    page.get_by_label('节点文稿').first.fill('原创第二稿')
    runner.get_by_role('button',name='运行当前画布').click()
    expect(runner.get_by_role('heading',name=doc['title']+' · 已完成')).to_be_visible()
    runner.get_by_role('button',name='将此运行结果存入本机档案').click()
    expect(history.locator('.ks-canvas-version-row')).to_have_count(2)
    comparison=runner.get_by_role('region',name='运行记录对比和导出')
    combo=comparison.get_by_label('对照运行记录')
    combo.select_option(combo.locator('option').nth(1).get_attribute('value'))
    expect(comparison).to_contain_text('2 项有差异')
    delta=comparison.locator('li').filter(has_text='整理要点')
    delta.locator('summary').click()
    expect(delta.locator('pre').first).to_have_text('• 原创第一稿\n• 核对正文')
    expect(delta.locator('pre').last).to_have_text('• 原创第二稿\n• 核对正文')
    for label,fmt in [('导出当前运行结构摘要','kejicode.canvas.run-summary'),('导出运行对比摘要','kejicode.canvas.run-comparison')]:
        with page.expect_download() as result:comparison.get_by_role('button',name=label).click()
        raw=pathlib.Path(result.value.path()).read_text();decoded=json.loads(raw)
        assert decoded['format']==fmt and decoded['replayable']==False
        for private in ['private-a','private-b','私有本机比较图','原创第一稿','原创第二稿','核对正文','自有原文']:
            assert private not in raw,private
    # Reload proves both run snapshots persisted independently of the earlier local canvas version.
    page.reload();expect(page.get_by_label('节点文稿').first).to_have_value('原创第一稿')
    runner=page.get_by_role('region',name='本机工作流执行');runner.get_by_role('button',name='查看本机运行记录').click()
    history=runner.locator('[aria-label="本机运行记录"] .ks-canvas-version-row')
    expect(history).to_have_count(2);history.first.get_by_role('button',name='打开运行记录').click()
    result=runner.locator('[aria-label="运行结果"] > ol > li').last
    result.locator('summary').click();expect(result.locator('pre')).to_have_text('• 原创第二稿\n• 核对正文')
    result.get_by_role('button',name='交付此步骤文稿到工坊').click()
    handoff=runner.get_by_role('region',name='交付步骤文稿到本机工坊')
    handoff.get_by_label('文稿交付目标工程').select_option(label='合成真实文字工坊')
    picker=handoff.get_by_label('文稿交付目标阶段')
    assert '文章封面' not in picker.inner_text()
    picker.select_option(label='文章大纲')
    handoff.get_by_label('工坊文稿名称').fill('画布人工核对稿')
    handoff.get_by_label('工坊文稿副本').fill('原操作号：11111111-2222-4333-8444-555555555555')
    handoff.get_by_role('button',name='预检工坊文稿副本').click()
    expect(handoff.get_by_role('alert')).to_contain_text('任务编号')
    expect(handoff.get_by_role('button',name='确认保存并关联本机工坊')).to_have_count(0)
    handoff.get_by_label('工坊文稿副本').fill('人工确认的独立本机整理文稿')
    handoff.get_by_role('button',name='预检工坊文稿副本').click()
    preview=handoff.locator('[aria-label="工坊文稿保存预检"]')
    expect(preview).to_contain_text('合成真实文字工坊 / 文章大纲')
    preview.locator('summary').click();expect(preview.locator('pre')).to_have_text('人工确认的独立本机整理文稿')
    handoff.get_by_role('button',name='取消文稿交付').click()
    assert len(workspace(page)['works'])==0
    handoff.get_by_role('button',name='预检工坊文稿副本').click()
    handoff.get_by_role('button',name='确认保存并关联本机工坊').click()
    expect(handoff.get_by_text('已保存独立本机文稿并关联',exact=False)).to_be_visible()
    expect(result.locator('pre')).to_have_text('• 原创第二稿\n• 核对正文')
    assert page.evaluate("document.documentElement.scrollWidth <= window.innerWidth+2")
    saved=workspace(page)
    assert len(saved['works'])==1 and saved['works'][0]['source']=='人工确认的独立本机整理文稿'
    linked=next(s for s in saved['projects'][0]['stages'] if s['id']=='outline')
    assert linked['workIds']==[saved['works'][0]['id']] and linked['prompt']==original and linked['status']=='todo'
    handoff.get_by_role('button',name='打开目标工坊').click()
    expect(page.get_by_label('编辑项目名称')).to_have_value('合成真实文字工坊')
    stage=page.locator('.ks-project-stage').filter(has=page.get_by_role('heading',name='文章大纲',exact=True))
    stage.get_by_text('素材引用 · 1 项',exact=True).click()
    expect(stage).to_contain_text('画布人工核对稿');expect(stage).to_contain_text('待处理');expect(page.get_by_label('文章大纲提示词')).to_have_value(original)
    page.reload()
    page.locator('.ks-project-list-item').filter(has_text='合成真实文字工坊').click()
    stage.get_by_text('素材引用 · 1 项',exact=True).click()
    expect(stage).to_contain_text('画布人工核对稿');expect(stage).to_contain_text('待处理')
    assert workspace(page)['works'][0]['source']=='人工确认的独立本机整理文稿'
    assert not external and not writes and not errors,(external,writes,errors)
    ctx.close();print('PASS',width,'post-run two independent archives/reload, exact output comparison, metadata-only downloads, rejected receipt data, cancelled preview no work, confirmed actual workshop phase ref+edited text persisted unchanged prompts/status; no network writes')
if __name__=='__main__':
    handler=functools.partial(Files,directory=str(ROOT/'.artifacts/web'))
    with http.server.ThreadingHTTPServer(('127.0.0.1',0),handler) as server,sync_playwright() as p:
        threading.Thread(target=server.serve_forever,daemon=True).start()
        browser=p.chromium.launch(executable_path=os.getenv('STUDIO_BROWSER','/usr/bin/chromium'),headless=True)
        try:
            for w in (1280,390):inspect(browser,'http://127.0.0.1:'+str(server.server_port),w)
        finally:browser.close();server.shutdown()
