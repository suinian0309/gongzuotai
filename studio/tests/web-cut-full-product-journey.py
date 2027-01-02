"""Built Web product journey through the real local server, director and project editor.
Run after Studio build using Python Playwright, FFmpeg+ffprobe, Node 24 and a local STUDIO_BROWSER.
All media is generated from color primitives and optional diagnostic tones (no music).
Use --audio to verify the same product path exports separate silent and mixed-audio files.
HTTP writes and off-origin requests are refused.
"""
import os,pathlib,subprocess,time,socket,tempfile,json,urllib.request,sys,array,math,wave
from playwright.sync_api import sync_playwright,expect
root=pathlib.Path.cwd()
with_audio='--audio' in sys.argv[1:]
RATE=48000
def make_tone(path,f,level):
    with wave.open(str(path),'wb') as w:
        w.setnchannels(1);w.setsampwidth(2);w.setframerate(RATE)
        raw=array.array('h',(int(32767*level*math.sin(2*math.pi*f*k/RATE)) for k in range(RATE*2)))
        if sys.byteorder!='little':raw.byteswap()
        w.writeframes(raw.tobytes())
def tone_level(samples,f,a,b):
    data=samples[int(a*RATE):int(b*RATE)];assert data
    if not f:return math.sqrt(sum(x*x for x in data)/len(data))
    return 2*abs(sum(x*complex(math.cos(2*math.pi*f*j/RATE),-math.sin(2*math.pi*f*j/RATE)) for j,x in enumerate(data)))/len(data)
with socket.socket() as sock:
    sock.bind(('127.0.0.1',0))
    port=sock.getsockname()[1]
origin=f'http://127.0.0.1:{port}'
env=dict(os.environ,STUDIO_PORT=str(port))
if 'STUDIO_BROWSER' not in os.environ:raise RuntimeError('Set STUDIO_BROWSER to an installed local Chromium/Edge executable')
with tempfile.TemporaryDirectory(prefix='studio-full-cut-') as tmp:
    p=pathlib.Path(tmp)
    for color,name in [('lime','green.webm'),('blue','blue.webm')]:
        subprocess.run(['ffmpeg','-v','error','-f','lavfi','-i',f'color={color}:s=320x180:r=25:d=2','-an','-c:v','libvpx','-y',str(p/name)],check=True)
    if with_audio:
        make_tone(p/'voice.wav',1000,.4);make_tone(p/'ambient.wav',2400,.3)
    with open(p/'server.log','w',encoding='utf8') as log:
        server=subprocess.Popen(['node','studio/web-local.cjs'],cwd=root,env=env,stdout=log,stderr=log)
        try:
            for _ in range(75):
                if server.poll() is not None:raise RuntimeError('Isolated local server exited')
                try:
                    if urllib.request.urlopen(origin,timeout=1).status==200:break
                except Exception:time.sleep(.12)
            else:raise RuntimeError('No isolated full shell')
            with sync_playwright() as api:
                browser=api.chromium.launch(executable_path=os.environ['STUDIO_BROWSER'],headless=True)
                for width in (1280,390):
                    ctx=browser.new_context(viewport={'width':width,'height':844},accept_downloads=True,reduced_motion='reduce')
                    external=[];writes=[];errors=[]
                    def policy(rt):
                        url=rt.request.url
                        if not url.startswith(origin+'/'):
                            external.append(url);return rt.abort()
                        if rt.request.method!='GET':
                            writes.append(rt.request.method+' '+url);return rt.abort()
                        return rt.continue_()
                    ctx.route('**/*',policy)
                    page=ctx.new_page();page.on('pageerror',lambda e:errors.append(str(e)))
                    page.goto(origin+'/#/drama')
                    for k,v in [('项目名称','真实入口时间线'+str(width)),('目标受众','自制样本'),('创作目标','双镜头'),('角色 / 核心主体','纯色图形'),('场景与环境','合成空白背景'),('导演专属补问','两个无声剪辑'),('素材与授权说明','完全自制，不含音乐'),('导演剧本','第一镜，绿色。\n第二镜，蓝色。')]:
                        page.get_by_label(k,exact=True).fill(v)
                    page.get_by_role('button',name='按本机规则拆分并预览镜头').click()
                    page.once('dialog',lambda d:d.accept())
                    page.get_by_role('button',name='确认镜头并创建一个本机视频项目').click()
                    expect(page).to_have_url(origin+'/#/projects')
                    page.get_by_role('button',name='专业编辑器').click()
                    page.get_by_text('专业时间线 · 源片剪辑、字幕与审片',exact=True).click()
                    panel=page.locator('details.ks-cut')
                    def btn(n):return panel.get_by_role('button',name=n,exact=True)
                    def lab(n):return panel.get_by_label(n,exact=True)
                    rights=[]
                    def attach_tone(kind,path,start,length,gain):
                        def consent(d):
                            if d.message!='请确认你有权在此项目中使用并导出所选本地声音，继续导入？':
                                errors.append('Unexpected audio dialogue');return d.dismiss()
                            rights.append(kind);d.accept()
                        page.once('dialog',consent);lab(kind+'原音频').set_input_files(str(path))
                        expect(panel.get_by_role('status')).to_contain_text(kind+'原件已核对')
                        for field,value in [('源入点（秒）','.1'),('镜头内起点（秒）',start),('时长（秒）',length),('音量（%）',gain)]:
                            lab(kind+field).fill(str(value))
                        btn('保存'+kind+'轨设置').click();expect(panel.get_by_role('status')).to_contain_text(kind+'轨设置已保存')
                    for i,name in enumerate(['green.webm','blue.webm']):
                        panel.locator('.ks-cut-tracks button').nth(i).click()
                        lab('时间线源片').set_input_files(str(p/name))
                        expect(panel.get_by_text('原件已匹配',exact=False)).to_be_visible()
                        lab('源片入点（秒）').fill('.4');lab('剪辑时长（秒）').fill('1')
                        btn('保存剪辑范围').click();expect(panel.get_by_role('status')).to_contain_text('剪辑范围已保存')
                        lab('字幕起点（秒）').fill('0');lab('字幕终点（秒）').fill('.6')
                        lab('字幕文本').fill('绿色样本' if i==0 else '蓝色样本');btn('添加时间字幕').click()
                        expect(panel.get_by_role('status')).to_contain_text('字幕已写入')
                        if with_audio:
                            if i==0:
                                attach_tone('配音',p/'voice.wav',.2,.45,50)
                                attach_tone('环境声',p/'ambient.wav',.35,.25,25)
                            else:attach_tone('环境声',p/'ambient.wav',.15,.85,25)
                    with page.expect_download(timeout=35000) as pending:
                        btn('导出源片剪辑 WebM（静音）').click()
                    file=p/f'cut-{width}.webm';pending.value.save_as(file)
                    probe=json.loads(subprocess.check_output(['ffprobe','-v','error','-show_streams','-show_format','-of','json',str(file)]))
                    assert [s['codec_type'] for s in probe['streams']]==['video']
                    assert probe['streams'][0]['width']==640 and probe['streams'][0]['height']==360
                    def rgb(at):
                        a=subprocess.check_output(['ffmpeg','-v','error','-ss',str(at),'-i',str(file),'-frames:v','1','-vf','crop=16:16:304:130,scale=1:1','-pix_fmt','rgb24','-f','rawvideo','-'])
                        assert len(a)==3;return list(a)
                    green,blue=rgb(.3),rgb(1.3);assert green[1]>175 and green[0]<70 and blue[2]>175 and blue[0]<70,(green,blue)
                    audio_metrics={}
                    if with_audio:
                        assert rights==['配音','环境声','环境声'],rights
                        with page.expect_download(timeout=35000) as pending:
                            btn('导出源片剪辑 WebM（含声音）').click()
                        mix=p/f'mix-{width}.webm';pending.value.save_as(mix)
                        mix_probe=json.loads(subprocess.check_output(['ffprobe','-v','error','-show_streams','-show_format','-of','json',str(mix)]))
                        assert {s['codec_type'] for s in mix_probe['streams']}=={'video','audio'}
                        assert next(s for s in mix_probe['streams'] if s['codec_type']=='audio')['codec_name']=='opus'
                        payload=subprocess.check_output(['ffmpeg','-v','error','-i',str(mix),'-vn','-af','aresample=async=1:first_pts=0,apad','-t','2','-ac','1','-ar',str(RATE),'-f','f32le','-'])
                        pcm=array.array('f');pcm.frombytes(payload)
                        if sys.byteorder!='little':pcm.byteswap()
                        levels={'early':tone_level(pcm,0,.05,.12),'voice':tone_level(pcm,1000,.26,.32),'overlap_voice':tone_level(pcm,1000,.43,.51),'overlap_ambient':tone_level(pcm,2400,.43,.51),'gap':tone_level(pcm,0,.8,.94),'second_ambient':tone_level(pcm,2400,1.3,1.45)}
                        assert levels['early']<.025 and levels['gap']<.025 and levels['voice']>.08 and levels['overlap_voice']>.08 and levels['overlap_ambient']>.025 and levels['second_ambient']>.025,levels
                        audio_metrics=dict(mixBytes=mix.stat().st_size,codec='opus',rightsConfirmed=len(rights),levels={k:round(v,4) for k,v in levels.items()})
                    assert not external and not writes and not errors,(external,writes,errors)
                    print(json.dumps(dict(width=width,actualFullWebEntry=True,videoBytes=file.stat().st_size,green=green,blue=blue,videoOnly=True,externalRequests=0,httpWrites=0,**audio_metrics),ensure_ascii=False),flush=True)
                    ctx.close()
                browser.close()
        finally:
            if server.poll() is None:
                server.terminate();server.wait()
