"""Built Web canvas local recipe journey; two isolated browser contexts, no live account."""
import base64,functools,http.server,json,os,pathlib,struct,threading,zlib
from playwright.sync_api import sync_playwright,expect
ROOT=pathlib.Path(__file__).resolve().parents[2]
class Files(http.server.SimpleHTTPRequestHandler):
    def log_message(self,*args):pass

def png_data():
    def chunk(tag,value):
        return struct.pack('>I',len(value))+tag+value+struct.pack('>I',zlib.crc32(tag+value)&0xffffffff)
    return 'data:image/png;base64,'+base64.b64encode(b'\x89PNG\r\n\x1a\n'+chunk(b'IHDR',struct.pack('>IIBBBBB',1,1,8,6,0,0,0))+chunk(b'IDAT',zlib.compress(b'\x00\x19\x99\xe0\xff'))+chunk(b'IEND',b'')).decode()

def context(browser,origin,width):
    ctx=browser.new_context(viewport={'width':width,'height':844},reduced_motion='reduce',accept_downloads=True)
    external,writes,errors=[],[],[]
    def route(req):
        if not req.request.url.startswith(origin+'/'):
            external.append(req.request.url);return req.abort()
        if req.request.method!='GET':
            writes.append(req.request.method+' '+req.request.url);return req.abort()
        if '/studio/api/' in req.request.url:
            return req.fulfill(status=501,content_type='application/json',body='{"version":1,"state":"unavailable"}')
        return req.continue_()
    ctx.route('**/*',route)
    def page():
        p=ctx.new_page();p.on('pageerror',lambda err:errors.append(str(err)));p.goto(origin+'/#/canvas');return p
    def finish():
        assert not external and not writes and not errors,(external,writes,errors);ctx.close()
    return page,finish

def library(page):
    panel=page.get_by_role('region',name='我的本机工作流模板')
    panel.get_by_role('button',name='打开本机模板库').click()
    return panel
def prep(panel,name,include=False):
    panel.get_by_label('新模板名称').fill(name)
    if include:panel.get_by_label('也保留普通节点的明文文稿',exact=False).check()
    panel.get_by_role('button',name='预检当前画布模板').click()
    return panel.locator('[aria-label="模板预检结果"]')
def desktop(browser,origin):
    new,finish=context(browser,origin,1280);page=new()
    node=lambda id,title,text,x,y,**extra:dict(id=id,title=title,text=text,position={'x':x,'y':y},kind='text',width=250,height=180)|extra
    graph={'format':'kejicode.canvas','version':1,'title':'模板原始图','nodes':[
        node('seed','原文','原创产品甲\n纸张材质',30,30),
        node('outline','编辑整理','核对正文',330,30,action='outline'),
        node('pic','本机原创蓝色像素','图片说明',30,260,kind='image',image=png_data()),
        node('model','待模型确认','不得携带的模型专属提示',330,260,action='model')],
        'edges':[{'id':'e1','source':'seed','target':'outline'}],'viewport':{'x':0,'y':0,'zoom':0.6}}
    page.get_by_label('选择画布包').set_input_files({'name':'original.json','mimeType':'application/json','buffer':json.dumps(graph,ensure_ascii=False).encode()})
    page.get_by_role('button',name='确认导入画布').click()
    expect(page.get_by_label('画布名称')).to_have_value('模板原始图')
    panel=library(page)
    preview=prep(panel,'产品流程')
    expect(preview).to_contain_text('结构及标题，不含文稿')
    expect(preview).to_contain_text('排除 1 张图片、1 个模型提示词')
    expect(preview.locator('pre')).to_have_count(0)
    panel.get_by_role('button',name='保存为新模板').click()
    expect(panel.get_by_label('我的模板版本')).to_have_value('1')
    # A second tab reads the same family/head, then makes an independently prepared stale revision.
    tab2=new();p2=library(tab2)
    expect(p2.get_by_label('我的模板版本')).to_have_value('1')
    p2.get_by_role('button',name='从模板打开新草稿').click()
    expect(tab2.get_by_label('画布名称')).to_have_value('产品流程')
    prep(p2,'另一个标签内的改名')
    # Main tab opts into ordinary text; old v1 stays immutable.
    preview=prep(panel,'产品流程',include=True)
    preview.locator('summary').click()
    expect(preview).to_contain_text('原创产品甲')
    expect(preview).not_to_contain_text('不得携带的模型专属提示')
    page.once('dialog',lambda d:d.accept())
    panel.get_by_role('button',name='保存为所选模板的新版本').click()
    expect(panel.get_by_label('我的模板版本')).to_have_value('2')
    tab2.once('dialog',lambda d:d.accept())
    p2.get_by_role('button',name='保存为所选模板的新版本').click()
    expect(p2.get_by_role('alert')).to_contain_text('模板版本已变化')
    tab2.close()
    panel.get_by_label('我的模板版本').select_option('1')
    panel.get_by_role('button',name='追加所选模板').click()
    expect(page.get_by_label('节点标题')).to_have_count(8)
    # Original picture still present; v1 structure did not copy any image bytes or text.
    assert page.locator('.ks-canvas-node img').count()==1
    assert page.get_by_label('节点文稿').last.input_value()==''
    assert page.get_by_label('节点文稿').first.input_value()=='原创产品甲\n纸张材质'
    panel.get_by_label('我的模板版本').select_option('2')
    with page.expect_download() as result:
        panel.get_by_role('button',name='导出所选模板版本').click()
    raw=pathlib.Path(result.value.path()).read_bytes();recipe=json.loads(raw)
    assert recipe['format']=='kejicode.canvas.template' and len(recipe['document']['nodes'])==4
    assert all(n['kind']=='text' and 'image' not in n for n in recipe['document']['nodes'])
    assert not '不得携带的模型专属提示' in raw.decode() and not 'data:image/' in raw.decode()
    assert recipe['document']['nodes'][0]['text']=='原创产品甲\n纸张材质'
    assert page.evaluate("document.documentElement.scrollWidth <= window.innerWidth+2")
    page.reload();panel=library(page)
    expect(panel.get_by_label('我的模板版本')).to_have_value('2')
    panel.get_by_label('我的模板版本').select_option('1')
    page.once('dialog',lambda d:d.accept());panel.get_by_role('button',name='删除此历史模板版').click()
    expect(panel.get_by_label('我的模板版本')).to_have_value('2')
    expect(panel.get_by_label('我的模板版本').locator('option')).to_have_count(1)
    finish()
    print('PASS 1280: default redaction, two immutable versions, stale tab conflict, independent append, exact portable export, reload and history deletion')
    return raw

def mobile(browser,origin,raw):
    new,finish=context(browser,origin,390);page=new();panel=library(page)
    expect(panel.get_by_text('暂无自定义本机模板。')).to_be_visible()
    panel.get_by_label('选择模板包').set_input_files({'name':'portable.json','mimeType':'application/json','buffer':raw})
    expect(panel.get_by_text('文件预检通过；尚未加入模板库、未打开画布。')).to_be_visible()
    expect(page.get_by_label('节点标题')).to_have_count(0)
    panel.get_by_role('button',name='保存为新模板').click()
    expect(panel.get_by_label('我的模板版本')).to_have_value('1')
    panel.get_by_role('button',name='从模板打开新草稿').click()
    expect(page.get_by_label('画布名称')).to_have_value('产品流程')
    expect(page.get_by_label('节点标题')).to_have_count(4)
    first=page.get_by_label('节点文稿').first
    first.fill('手机本机已编辑原文')
    runner=page.get_by_role('region',name='本机工作流执行')
    goal=runner.get_by_label('局部运行目标');opts=goal.locator('option').all()
    target=next(o.get_attribute('value') for o in opts if '编辑整理' in o.inner_text())
    assert target!='outline'
    goal.select_option(target)
    runner.get_by_role('button',name='运行目标及前序').click()
    expect(runner.get_by_role('heading',name='产品流程 · 已完成')).to_be_visible()
    row=runner.locator('[aria-label="运行结果"] li').last
    row.locator('summary').click();expect(row.locator('pre')).to_have_text('• 手机本机已编辑原文\n• 核对正文')
    assert page.evaluate("document.documentElement.scrollWidth <= window.innerWidth+2")
    # Deleting a library family does not delete the independent canvas draft.
    page.once('dialog',lambda d:d.accept());panel.get_by_role('button',name='删除整组模板').click()
    expect(panel.get_by_text('暂无自定义本机模板。')).to_be_visible()
    expect(page.get_by_label('节点文稿').first).to_have_value('手机本机已编辑原文')
    finish()
    print('PASS 390: independent context import preflight, fresh editable DAG with new IDs, actual local execution, deleting template leaves current canvas; zero HTTP writes or external calls')

if __name__=='__main__':
    handler=functools.partial(Files,directory=str(ROOT/'.artifacts/web'))
    with http.server.ThreadingHTTPServer(('127.0.0.1',0),handler) as server,sync_playwright() as p:
        threading.Thread(target=server.serve_forever,daemon=True).start()
        browser=p.chromium.launch(executable_path=os.getenv('STUDIO_BROWSER','/usr/bin/chromium'),headless=True)
        try:
            origin='http://127.0.0.1:'+str(server.server_port);mobile(browser,origin,desktop(browser,origin))
        finally:
            browser.close();server.shutdown()
