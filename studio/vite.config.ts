import {defineConfig} from 'vite'
import react from '@vitejs/plugin-react'
import {readFileSync,writeFileSync} from 'node:fs'
import {normalizeGalleryEntries} from '../src/studio/promptGalleryData'
const base=process.env.STUDIO_URL
if(!base || !/^https:\/\/[a-zA-Z0-9.-]+\/v1$/.test(base)) throw Error('Set STUDIO_URL to the HTTPS gateway ending in /v1')
writeFileSync('studio/endpoint.json',JSON.stringify(base))

// Keep original image prompts in a local, lazy-loaded classic JS asset. The
// Electron file origin and Android WebView asset bridge can both load it,
// and the DSH client still uses its existing paginated Host API.
function promptCatalogAsset(){
  return {
    name:'studio-original-prompt-catalog',
    generateBundle(this:{emitFile:(file:{type:'asset';fileName:string;source:string})=>unknown}){
      const sources=['prompts','gpt-image-2'] as const
      const result=Object.fromEntries(sources.map(source=>{
        const raw=readFileSync('src/client/app/promptLibrary/datasets/'+source+'.data.ts','utf8')
        const match=raw.match(/const data: RawPromptDataset = (\{[\s\S]*\})\r?\nexport default data/)
        if(!match)throw Error('Invalid generated prompt source: '+source)
        const entries=normalizeGalleryEntries(JSON.parse(match[1]),source).entries
        if(!entries.length)throw Error('Empty generated prompt catalog: '+source)
        return [source,entries]
      }))
      this.emitFile({type:'asset',fileName:'assets/studio-prompts.js',source:'window.__studioPromptCatalog='+JSON.stringify(result)+';\n'})
    }
  }
}
export default defineConfig({
 root:'studio', base:'./', plugins:[react(),promptCatalogAsset()],
 define:{__STUDIO_URL__:JSON.stringify(base)},
 build:{outDir:'../.artifacts/web',emptyOutDir:true,target:'es2020'}
})
