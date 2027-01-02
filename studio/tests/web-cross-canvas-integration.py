"""Merged real Web: image/role -> portable text graph -> real workshop/V1 account -> synthetic lab image/video review."""
import io,json,os,pathlib,re,subprocess
from PIL import Image,ImageDraw
from playwright.sync_api import sync_playwright,expect
ROOT=pathlib.Path(__file__).resolve().parents[2]
def pixel(n):
    im=Image.new('RGB',(32,24),(30+70*n,120,180));ImageDraw.Draw(im).rectangle((8,6,20,14),fill=(220,100+20*n,40))
    buf=io.BytesIO();im.save(buf,format='PNG');return buf.getvalue()
def context(browser,origin,width,account):
    ctx=browser.new_context(viewport={'width':width,'height':844},reduced_motion='reduce',accept_downloads=True)
    ctx.add_cookies([{'name':'studio-fixture','value':account,'url':origin+'/'}])
    external,invalid,errors,writes,reads=[],[],[],[],[]
    def gate(req):
        url,method=req.request.url,req.request.method
        if not url.startswith(origin+'/'):
            external.append(url);return req.abort()
        if method!='GET':
            allowed=method=='POST' and url==origin+'/studio/api/media-lab/tasks' or method=='PUT' and url.startswith(origin+'/studio/api/projects/') and req.request.headers.get('x-studio-project-family')=='canvas'
            if not allowed:
                invalid.append(method+' '+url);return req.abort()
            writes.append((method,url,json.loads(req.request.post_data)))
        elif '/studio/api/' in url:reads.append(url)
        return req.continue_()
    ctx.route('**/*',gate);page=ctx.new_page();page.on('pageerror',lambda e:errors.append(str(e)))
    def finish():
        assert not external and not invalid and not errors,(external,invalid,errors);ctx.close()
    return page,writes,reads,finish
def workspace(page):
    return page.evaluate("""async()=>{
      const db=await new Promise((ok,no)=>{const q=indexedDB.open('kejicode-studio-workspace',1);q.onsuccess=()=>ok(q.result);q.onerror=()=>no(q.error)});
      return await new Promise((ok,no)=>{const q=db.transaction('workspace','readonly').objectStore('workspace').get('current');q.onsuccess=()=>{db.close();ok(q.result)};q.onerror=()=>{db.close();no(q.error)}})
    }""")
def export_graph(page):
    with page.expect_download() as dl:page.get_by_role('button',name='导出画布',exact=True).click()
    return pathlib.Path(dl.value.path()).read_text()
def lab_review(page,origin,reads,writes,kind,scenario):
    page.goto(origin+'/#/tasks')
    lab=page.get_by_role('region',name='独立本机媒体任务测试')
    lab.get_by_role('button',name='检查本机媒体测试授权').click()
    expect(lab.get_by_text('已取得明确注册的本机合成测试授权。',exact=False)).to_be_visible()
    lab.get_by_label('合成测试分组').select_option('7');lab.get_by_label('合成媒体类型').select_option(kind)
    lab.get_by_label('合成任务场景').select_option(scenario);lab.get_by_label('本机测试提示词').fill('合成专用输入不可随卡片保存 '+kind)
    lab.get_by_label('确认测试文字权利').check();before=len(writes)
    lab.get_by_role('button',name='预检本机测试任务').click();assert len(writes)==before
    lab.get_by_role('button',name='确认创建一次本机测试任务').click()
    expect(lab.get_by_text('已创建一个独立本机测试任务',exact=False)).to_be_visible()
    op=lab.get_by_label('当前本机测试操作号').get_attribute('value');assert re.fullmatch('[0-9a-f-]{36}',op or '')
    assert len(writes)==before+1
    # A real existing synthetic record; verify terminal state with one manual read, no result retrieval.
    page.wait_for_timeout(1100);lab.get_by_role('button',name='手动读取当前测试任务').click()
    state='completed' if scenario=='success' else 'unknown'
    expect(lab.locator('[aria-label="本机测试任务状态"]')).to_contain_text('（'+state+'）')
    rcount=len([q for q in reads if '/media-lab/' in q])
    lab.get_by_role('button',name='将此合成测试回执带到画布核对').click()
    card=page.get_by_role('region',name='任务来源核对卡')
    expect(card.get_by_role('heading',name='独立本机合成测试（非商业账务）')).to_be_visible()
    expect(card).to_contain_text(op);expect(card).to_contain_text('（'+state+'）')
    expect(card).to_contain_text('1024 × 1024 PNG' if kind=='image' else '15 秒 / 720p MP4')
    expect(page.get_by_label('节点标题')).to_have_count(2)
    original_nodes=page.get_by_label('节点标题').count()
    card.get_by_role('button',name='追加可编辑任务核对工作流').click()
    expect(page.get_by_label('节点标题')).to_have_count(original_nodes+3)
    expect(page.get_by_label('节点运行方式').nth(original_nodes+1)).to_have_value('model')
    runner=page.get_by_role('region',name='本机工作流执行');runner.get_by_role('button',name='运行当前画布').click()
    expect(runner.locator('[aria-label="运行结果"] h4').first).to_contain_text('部分未完成')
    expect(runner.locator('[aria-label="运行结果"] > ol > li').filter(has=page.get_by_text('合成测试规格（不调用模型）',exact=True))).to_contain_text('待授权')
    raw=export_graph(page)
    assert op not in raw and '合成专用输入不可随卡片保存' not in raw and 'data:image/' not in raw
    assert len(writes)==before+1 and len([q for q in reads if '/media-lab/' in q])==rcount and not any('/result?' in q for q in reads)
    vault=page.get_by_role('region',name='我的账户画布工程');vault.get_by_role('button',name='读取我的账户画布').click()
    vault.get_by_role('button',name='预检新账户画布').click();expect(vault.get_by_role('alert')).to_contain_text('待授权模型')
    assert len(writes)==before+1
    assert page.evaluate("document.documentElement.scrollWidth<=innerWidth+2")
    page.evaluate("window.dispatchEvent(new Event('offline'))");expect(card).to_have_count(0)
def desktop(browser,origin):
    page,writes,reads,finish=context(browser,origin,1280,'a1')
    page.goto(origin+'/#/projects');page.get_by_label('工坊类型').select_option('gzh')
    page.get_by_label('项目名称',exact=True).fill('跨模块真实文字工坊');page.get_by_role('button',name='创建项目',exact=True).click()
    expect(page.get_by_label('编辑项目名称')).to_have_value('跨模块真实文字工坊')
    page.goto(origin+'/#/create');desk=page.get_by_role('region',name='Web 创作工作台')
    desk.get_by_label('创作提示词').fill('原创合成产品说明')
    # Two distinct original pictures, actual image-workshop derivative and references.
    for i in (1,2):
        desk.get_by_role('button',name='本地图像后期',exact=True).click()
        dlg=page.get_by_role('dialog',name='本地图像后期工坊')
        dlg.get_by_label('我有权处理所选原图，并仅在本机保存或引用',exact=False).check()
        dlg.get_by_label('选择后期原图').set_input_files({'name':f'cross-owned-{i}.png','mimeType':'image/png','buffer':pixel(i)})
        expect(dlg.get_by_role('status')).to_contain_text('原图已载入')
        dlg.get_by_role('button',name='右转 90°',exact=True).click()
        dlg.get_by_role('button',name='另存并插入 @素材',exact=True).click()
        expect(dlg.get_by_role('status')).to_contain_text('并插入 @素材'+str(i))
        page.once('dialog',lambda d:d.accept())
        dlg.get_by_role('button',name='关闭图像后期',exact=True).click();expect(dlg).to_have_count(0)
    expect(desk.get_by_label('创作提示词')).to_have_value('原创合成产品说明 @素材1 @素材2')
    expect(desk.get_by_label('本机参考绑定')).to_contain_text('仅本机参考，未上传')
    # New role assembly really binds derivatives independently, retains local combination explicitly.
    desk.get_by_role('button',name='参考素材角色装配',exact=False).click()
    roles=desk.get_by_role('region',name='本机参考素材角色装配')
    for i,role in enumerate(('start-frame','end-frame')):
        roles.get_by_label('选择输入角色').select_option(role)
        roles.get_by_label('我有权将本次选中的文件作为本机参考使用',exact=False).check()
        choice=roles.get_by_label('选已有本机参考作品')
        choice.select_option(choice.locator('option').nth(i+1).get_attribute('value'))
        roles.get_by_role('button',name='绑定选中作品副本').click()
        expect(roles.get_by_role('status')).to_contain_text('加入本机组合')
    expect(roles.locator('.kc-irs-slot')).to_have_count(2)
    roles.get_by_role('button',name='保存本机参考组合').click();expect(roles.get_by_role('status')).to_contain_text('已保存本机参考组合')
    oldworks=workspace(page)['works'];assert len(oldworks)==2
    # Text-only transfer is explicit; the departing role/media bindings cannot travel or dangle.
    page.once('dialog',lambda d:d.accept())
    desk.get_by_role('button',name='将当前文稿带到画布').click()
    expect(page.get_by_label('创作草稿交接说明')).to_contain_text('2 个本机素材标记转为待重绑占位')
    page.get_by_role('button',name='用创作台草稿追加工作流').click()
    expect(page.get_by_label('节点文稿').first).to_have_value('原创合成产品说明 [素材待重绑] [素材待重绑]')
    runner=page.get_by_role('region',name='本机工作流执行');runner.get_by_role('button',name='运行当前画布').click()
    expect(runner.get_by_role('heading',name='未命名画布 · 已完成')).to_be_visible()
    result=runner.locator('[aria-label="运行结果"] > ol > li').last;result.locator('summary').click()
    expect(result.locator('pre')).to_have_text('• 原创合成产品说明 [素材待重绑] [素材待重绑]')
    result.get_by_role('button',name='交付此步骤文稿到工坊').click()
    handoff=runner.get_by_role('region',name='交付步骤文稿到本机工坊')
    handoff.get_by_label('文稿交付目标工程').select_option(label='跨模块真实文字工坊')
    handoff.get_by_label('文稿交付目标阶段').select_option('outline')
    handoff.get_by_label('工坊文稿名称').fill('跨模块整理稿')
    handoff.get_by_role('button',name='预检工坊文稿副本').click()
    handoff.get_by_role('button',name='确认保存并关联本机工坊').click()
    expect(handoff.get_by_text('已保存独立本机文稿并关联',exact=False)).to_be_visible()
    ws=workspace(page);assert len(ws['works'])==3
    text=next(w for w in ws['works'] if w['kind']==3);assert '[素材待重绑]' in text['source'] and '@素材1' not in text['source']
    stage=next(s for s in ws['projects'][0]['stages'] if s['id']=='outline');assert stage['workIds']==[text['id']] and stage['status']=='todo'
    page.get_by_role('button',name='保存本机版本').click();expect(page.get_by_role('heading',name='本机版本 1/5')).to_be_visible()
    vault=page.get_by_role('region',name='我的账户画布工程');vault.get_by_role('button',name='读取我的账户画布').click()
    vault.get_by_label('同时上传普通节点的明文文稿',exact=False).check();vault.get_by_role('button',name='预检新账户画布').click()
    assert not writes
    vault.get_by_role('button',name='确认保存到当前账户画布').click();expect(vault.get_by_text('账户已确认保存画布',exact=False)).to_be_visible()
    assert len(writes)==1 and writes[0][0]=='PUT'
    archive=writes[0][2];encoded=json.dumps(archive,ensure_ascii=False);pid=archive['project']['id']
    assert '[素材待重绑]' in encoded and '@素材1' not in encoded and 'data:image/' not in encoded and 'cross-owned-' not in encoded
    for work in oldworks:assert work['id'] not in encoded
    lab_review(page,origin,reads,writes,'image','success')
    finish();print('PASS 1280: real two-image edits and role assembly -> explicit text-only canvas -> actual workshop reference + V1 account snapshot; real synthetic PNG receipt -> transient review, model gate, no extra task or output fetch')
    return pid
def mobile(browser,origin,pid):
    page,writes,reads,finish=context(browser,origin,390,'a2');page.goto(origin+'/#/canvas')
    vault=page.get_by_role('region',name='我的账户画布工程');vault.get_by_role('button',name='读取我的账户画布').click()
    vault.get_by_label('待恢复的账户画布').select_option(pid);vault.get_by_role('button',name='查看账户画布版本').click()
    vault.get_by_label('待恢复的账户画布版本').select_option('1');vault.get_by_role('button',name='读取此账户画布版本').click()
    vault.get_by_role('button',name='恢复为独立本机画布').click()
    expect(page.get_by_label('节点文稿').first).to_have_value('原创合成产品说明 [素材待重绑] [素材待重绑]')
    expect(page.get_by_role('heading',name='本机版本 1/5')).to_be_visible()
    assert not writes
    lab_review(page,origin,reads,writes,'video','unknown')
    assert len(writes)==1 and writes[0][0]=='POST'
    finish();print('PASS 390: new same-account browser restores independent V1 text graph; verified unknown synthetic MP4 task -> separate read-only source and non-invokable plan, no commercial actions')
def other(browser,origin,pid):
    page,writes,reads,finish=context(browser,origin,390,'b1');page.goto(origin+'/#/canvas')
    vault=page.get_by_role('region',name='我的账户画布工程');vault.get_by_role('button',name='读取我的账户画布').click()
    expect(vault.get_by_text('当前账户尚未保存画布工程。')).to_be_visible()
    outcome=page.evaluate("""async(id)=>{const d=await (await fetch('/studio/api/projects',{headers:{'X-Studio-Project-Family':'canvas'}})).json();return [d.projects.length,(await fetch('/studio/api/projects/'+id+'/versions/1',{headers:{'X-Studio-Project-Family':'canvas','X-Studio-Context':d.context}})).status]}""",pid)
    assert outcome==[0,404] and not writes;finish();print('PASS separate synthetic subject cannot access saved account canvas')
if __name__=='__main__':
    proc=subprocess.Popen(['node',str(ROOT/'studio/tests/web-cross-integrated-browser-fixture.cjs')],cwd=ROOT,stdout=subprocess.PIPE,text=True)
    try:
        origin=proc.stdout.readline().strip();assert origin.startswith('http://127.0.0.1:'),origin
        with sync_playwright() as p:
            browser=p.chromium.launch(executable_path=os.getenv('STUDIO_BROWSER','/usr/bin/chromium'),headless=True)
            try:
                pid=desktop(browser,origin);mobile(browser,origin,pid);other(browser,origin,pid)
            finally:browser.close()
    finally:proc.terminate();proc.wait(timeout=10)
