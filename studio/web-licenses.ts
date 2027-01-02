import {readFileSync} from 'node:fs'
import {canvasLicenses} from '../src/studio/web/vendor/CanvasLicenses'
// Preserve copyright texts in the delivered, built bundle, not just the source repo.
export function webLicenseAssets(){
  return {name:'studio-web-licensed-sources',generateBundle(this:{emitFile:(a:{type:'asset';fileName:string;source:string})=>unknown}){
    const emit=(name:string,source:string)=>this.emitFile({type:'asset',fileName:'licenses/'+name,source})
    const sources:Record<string,string>={'gongzuotai-MIT.txt':'LICENSE','videofly-MIT.txt':'src/studio/web/vendor/videofly/LICENSE','beatdesign-Apache-2.0.txt':'src/studio/web/vendor/beatdesign/LICENSE','infinite-canvas-MIT.txt':'src/studio/web/vendor/infinite-canvas/LICENSE','infinite-canvas-adaptations.txt':'src/studio/web/vendor/infinite-canvas/UPSTREAM.md','web-sources.txt':'studio/WEB_SOURCES.md'}
    for(const [name,path] of Object.entries(sources)) emit(name,readFileSync(path,'utf8'))
    const aid=readFileSync('src/studio/web/aidNineGridCameraAngles.ts','utf8').match(/MIT License[\s\S]*?SOFTWARE\./)?.[0]
    if(!aid)throw Error('missing required AID license');emit('aid-studio-MIT.txt',aid+'\n')
    emit('react-flow-and-dependencies.txt',canvasLicenses)
    emit('index.txt','KejiCode Studio Web / 第三方版权与许可\n\n'+[...Object.keys(sources),'aid-studio-MIT.txt','react-flow-and-dependencies.txt'].join('\n')+'\n')
  }}
}