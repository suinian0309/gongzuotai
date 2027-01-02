"""Real Web + SQLite + existing project routes, synthetic users/contexts and no provider requests."""
import json,os,pathlib,subprocess
from playwright.sync_api import sync_playwright,expect
ROOT=pathlib.Path(__file__).resolve().parents[2]

def session(browser,origin,width,account):
    ctx=browser.new_context(viewport={'width':width,'height':844},reduced_motion='reduce')
    ctx.add_cookies([{'name':'studio-fixture','value':account,'url':origin+'/'}])
    outside,writes,errors,projects=[],[],[],[]
    def route(req):
        url,method=req.request.url,req.request.method
        if not url.startswith(origin+'/'):
            outside.append(url);return req.abort()
        if '/studio/api/projects' in url:projects.append((method,url))
        if method!='GET':
            if method!='PUT' or '/studio/api/projects/' not in url or req.request.headers.get('x-studio-project-family')!='canvas':
                outside.append(method+' '+url);return req.abort()
            writes.append((url,json.loads(req.request.post_data)))
        return req.continue_()
    ctx.route('**/*',route)
    page=ctx.new_page();page.on('pageerror',lambda e:errors.append(str(e)));page.goto(origin+'/#/canvas')
    panel=page.get_by_role('region',name='我的账户画布工程')
    def finish():
        assert not outside and not errors,(outside,errors);ctx.close()
    return page,panel,writes,projects,finish

def desktop(browser,origin):
    page,panel,writes,projects,finish=session(browser,origin,1280,'a1')
    node=lambda id,title,text,x,action='gather':{'id':id,'kind':'text','title':title,'text':text,'position':{'x':x,'y':30},'width':250,'height':180,'action':action}
    draft={'format':'kejicode.canvas','version':1,'title':'跨浏览器文字画布',
           'nodes':[node('seed','正文','桌面原创初稿',30),node('outline','整理要点','核对正文',330,'model')],
           'edges':[{'id':'link','source':'seed','target':'outline'}],'viewport':{'x':0,'y':0,'zoom':0.6}}
    page.get_by_label('选择画布包').set_input_files({'name':'synth.json','mimeType':'application/json','buffer':json.dumps(draft,ensure_ascii=False).encode()})
    page.get_by_role('button',name='确认导入画布').click()
    expect(page.get_by_label('画布名称')).to_have_value(draft['title'])
    assert not projects
    panel.get_by_role('button',name='读取我的账户画布').click()
    expect(panel.get_by_text('当前账户尚未保存画布工程。')).to_be_visible()
    panel.get_by_role('button',name='预检新账户画布').click()
    expect(panel.get_by_role('alert')).to_contain_text('图片或待授权模型')
    assert not writes
    page.get_by_label('节点运行方式').nth(1).select_option('outline')
    panel.get_by_role('button',name='预检新账户画布').click()
    preview=panel.locator('[aria-label="账户画布上传预检"]')
    expect(preview).to_contain_text('不包含文稿正文')
    expect(preview.locator('pre')).to_have_count(0)
    panel.get_by_role('button',name='取消账户画布上传').click()
    assert not writes
    panel.get_by_label('同时上传普通节点的明文文稿',exact=False).check()
    panel.get_by_role('button',name='预检新账户画布').click()
    preview.locator('summary').click()
    expect(preview).to_contain_text('桌面原创初稿')
    assert not writes
    panel.get_by_role('button',name='确认保存到当前账户画布').click()
    expect(panel.get_by_text('账户已确认保存画布：跨浏览器文字画布 · 第 1 版。')).to_be_visible()
    assert len(writes)==1
    pid=writes[0][1]['project']['id']
    assert writes[0][1]['project']['type']=='canvas' and writes[0][1]['works']==[]
    page.get_by_label('节点文稿').first.fill('桌面第二稿')
    panel.get_by_role('button',name='预检同一账户画布的新版本').click()
    expect(preview).to_contain_text('基准第 1 版')
    # This later edit is not silently uploaded.
    page.get_by_label('节点文稿').first.fill('未预检的第三稿')
    panel.get_by_role('button',name='确认保存到当前账户画布').click()
    expect(panel.get_by_text('账户已确认保存画布：跨浏览器文字画布 · 第 2 版。')).to_be_visible()
    assert len(writes)==2 and writes[-1][1]['project']['id']==pid
    assert writes[-1][1]['project']['document']['graph']['nodes'][0]['text']=='桌面第二稿'
    # This is a legacy workshop request by the same authorized synthetic account; canvas is filtered.
    assert page.evaluate("async()=> (await (await fetch('/studio/api/projects')).json()).projects.length")==0
    assert page.evaluate("document.documentElement.scrollWidth <= window.innerWidth+2")
    finish();print('PASS 1280: explicit read, denied model preflight, structure-only cancellation, confirmed text snapshots v1/v2, no later-edit leakage; legacy list excludes canvas')
    return pid

def mobile(browser,origin,pid):
    page,panel,writes,projects,finish=session(browser,origin,390,'a2')
    expect(page.get_by_label('节点标题')).to_have_count(0)
    assert not projects
    panel.get_by_role('button',name='读取我的账户画布').click()
    expect(panel.get_by_label('待恢复的账户画布').locator('option')).to_have_count(2)
    panel.get_by_label('待恢复的账户画布').select_option(pid)
    panel.get_by_role('button',name='查看账户画布版本').click()
    panel.get_by_label('待恢复的账户画布版本').select_option('2')
    panel.get_by_role('button',name='读取此账户画布版本').click()
    expect(panel.get_by_text('已读取指定画布版本，仅预览。',exact=False)).to_be_visible()
    expect(page.get_by_label('节点标题')).to_have_count(0)
    panel.get_by_role('button',name='恢复为独立本机画布').click()
    expect(panel.get_by_text('已将第 2 版恢复为独立、可编辑的本机画布版本；账户原件未改。')).to_be_visible()
    expect(page.get_by_role('heading',name='本机版本 1/5')).to_be_visible()
    expect(page.get_by_label('节点文稿').first).to_have_value('桌面第二稿')
    page.get_by_label('节点文稿').first.fill('手机恢复后改稿')
    runner=page.get_by_role('region',name='本机工作流执行')
    target=runner.get_by_label('局部运行目标').locator('option').last.get_attribute('value')
    assert target!='outline'
    runner.get_by_label('局部运行目标').select_option(target)
    runner.get_by_role('button',name='运行目标及前序').click()
    expect(runner.get_by_role('heading',name='跨浏览器文字画布 · 已完成')).to_be_visible()
    row=runner.locator('[aria-label="运行结果"] li').last
    row.locator('summary').click();expect(row.locator('pre')).to_have_text('• 手机恢复后改稿\n• 核对正文')
    assert not writes and page.evaluate("document.documentElement.scrollWidth <= window.innerWidth+2")
    page.reload()
    expect(page.get_by_label('节点文稿').first).to_have_value('桌面第二稿')
    expect(page.get_by_role('button',name='读取我的账户画布')).to_be_visible()
    assert not writes
    finish();print('PASS 390: same synthetic user new browser session; explicit selected-version read, independent persisted local version, editable actual local DAG run, reload; no account writes')

def other(browser,origin,pid):
    page,panel,writes,projects,finish=session(browser,origin,390,'b1')
    panel.get_by_role('button',name='读取我的账户画布').click()
    expect(panel.get_by_text('当前账户尚未保存画布工程。')).to_be_visible()
    r=page.evaluate("""async(pid)=>{const d=await (await fetch('/studio/api/projects',{headers:{'X-Studio-Project-Family':'canvas'}})).json();const r=await fetch('/studio/api/projects/'+pid+'/versions/1',{headers:{'X-Studio-Project-Family':'canvas','X-Studio-Context':d.context}});return [d.projects.length,r.status]}""",pid)
    assert r==[0,404] and not writes
    finish();print('PASS separate synthetic account: no canvas directory entries; specifically requested other-account ID is 404')

if __name__=='__main__':
    proc=subprocess.Popen(['node',str(ROOT/'studio/tests/web-canvas-project-browser-fixture.cjs')],cwd=ROOT,stdout=subprocess.PIPE,text=True)
    try:
        origin=proc.stdout.readline().strip()
        assert origin.startswith('http://127.0.0.1:'),origin
        with sync_playwright() as p:
            browser=p.chromium.launch(executable_path=os.getenv('STUDIO_BROWSER','/usr/bin/chromium'),headless=True)
            try:
                pid=desktop(browser,origin);mobile(browser,origin,pid);other(browser,origin,pid)
            finally:browser.close()
    finally:
        proc.terminate();proc.wait(timeout=10)
