'use strict'
const {spawnSync}=require('node:child_process'),fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict')
function makeFixture(dir){
 const p=path.join(dir,'own-synthetic.mp4')
 // Original flat-color geometric silent test pattern, not generated from any user asset or song.
 const build=spawnSync('ffmpeg',['-loglevel','error','-f','lavfi','-i','color=c=0x263d68:s=1280x720:r=12','-vf','drawbox=x=160:y=120:w=400:h=400:color=0x85c7ae:t=fill,drawbox=x=700:y=320:w=380:h=180:color=0xf3d49f:t=fill','-t','15','-an','-c:v','libx264','-threads','1','-pix_fmt','yuv420p','-movflags','+faststart','-y',p],{encoding:'utf8',windowsHide:true})
 assert.equal(build.status,0,build.stderr||'ffmpeg fixture')
 const probe=spawnSync('ffprobe',['-v','error','-show_streams','-show_format','-of','json',p],{encoding:'utf8',windowsHide:true})
 assert.equal(probe.status,0,probe.stderr)
 const m=JSON.parse(probe.stdout),video=m.streams.find(x=>x.codec_type==='video')
 assert.equal(video.width,1280);assert.equal(video.height,720);assert.equal(Number(m.format.duration),15)
 assert.equal(m.streams.some(x=>x.codec_type==='audio'),false)
 return fs.readFileSync(p)
}
module.exports={makeFixture}
