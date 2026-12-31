import {defineConfig} from 'vite'
import react from '@vitejs/plugin-react'
import {writeFileSync} from 'node:fs'
const base=process.env.STUDIO_URL
if(!base || !/^https:\/\/[a-zA-Z0-9.-]+\/v1$/.test(base)) throw Error('Set STUDIO_URL to the HTTPS gateway ending in /v1')
writeFileSync('studio/endpoint.json',JSON.stringify(base))
export default defineConfig({
 root:'studio', base:'./', plugins:[react()],
 define:{__STUDIO_URL__:JSON.stringify(base)},
 build:{outDir:'../.artifacts/web',emptyOutDir:true,target:'es2020'}
})
