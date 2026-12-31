/**
 * Host-side HTTP API — orchestration entry point.
 *
 * Every route is registered as an *exact* route on the official Harness
 * `webServer` service (path parameters are NOT supported — ids travel as query
 * parameters). Handlers are written against the Web Fetch API (`Request`/
 * `Response`); the caller supplies a bridge that adapts them to the host's
 * Node request/response pair.
 *
 * Route handlers are grouped by domain in `routes/`:
 *   creations.ts   — creation records CRUD / status / cover / batch
 *   generation.ts  — image-gen, text-gen config, tasks, analytics, backends
 *   assets.ts      — asset binary/metadata, upload, delete, storage cleanup
 *   content.ts     — templates, inspirations, storyboard, publish, export
 *   graphic.ts     — graphic studio session persistence + ZIP export
 *   shared.ts      — ApiDeps / RegisterRoute types and shared helpers
 */

import {readFile as studioRead} from 'node:fs/promises'
import {relay,endpoint} from '../../studio/gateway'
import {StudioWorkspaceConflictError,StudioWorkspaceValidationError} from '../storage/StudioWorkspaceRepository'
import { registerAssetRoutes } from './routes/assets'
import { registerContentRoutes } from './routes/content'
import { registerCreationRoutes } from './routes/creations'
import { registerGenerationRoutes } from './routes/generation'
import { registerGraphicRoutes } from './routes/graphic'
import { registerPublishRoutes } from './routes/publish'
import { registerStorybookRoutes } from './routes/storybook'
import { registerComicRoutes } from './routes/comic'
import { registerGzhRoutes } from './routes/gzh'
import { registerHotSpotRoutes } from './routes/hotspot'
import { registerInspirationSaveRoutes } from './routes/inspiration'
import { registerMuseRoutes } from './routes/muse'
import { registerDiehaoRoutes } from './routes/diehao'
import { registerOpenMontageRoutes } from './routes/openmontage'
import { registerCatalogRoutes } from './routes/catalogs'
import { registerEcomRoutes } from './routes/ecom'
import type { ApiDeps, RegisterRoute } from './routes/shared'

export type { ApiDeps, RegisterRoute } from './routes/shared'

export function registerApiRoutes(deps: ApiDeps, register: RegisterRoute) {
  if(deps.studioWorkspace){
    register('/api/paipiange.studio.workspace',['GET','POST'],async request=>{
      const headers={'Cache-Control':'no-store'}
      try{
        if(request.method==='GET')return Response.json(deps.studioWorkspace!.get(),{headers})
        const body=await request.json() as {revision?:unknown;workspace?:unknown}
        return Response.json(deps.studioWorkspace!.save(body.revision,body.workspace),{headers})
      }catch(error){
        if(error instanceof StudioWorkspaceConflictError)return Response.json({error:'工作区版本冲突，请核对最新版本',code:'WORKSPACE_CONFLICT',details:{currentRevision:error.currentRevision}},{status:409,headers})
        if(error instanceof StudioWorkspaceValidationError)return Response.json({error:'工作区格式或容量不符合Host存储要求，请保留本地恢复副本',code:'WORKSPACE_VALIDATION'},{status:422,headers})
        return Response.json({error:'工作区读取或保存失败'},{status:500,headers})
      }
    })
  }
  register('/api/paipiange.studio.templates',['GET'],async () => new Response(
    new Uint8Array(await studioRead(new URL('./templates.png',import.meta.url))),
    {headers:{'Content-Type':'image/png'}}
  ))
  register('/api/paipiange.studio', ['POST'], async request => {
    try {
      return Response.json(await relay(endpoint,await request.json()),{headers:{'Cache-Control':'no-store'}})
    } catch (e) {
      const message=e instanceof Error && /^中转站 HTTP [0-9]{3}$/.test(e.message)?e.message:'请求失败，请检查网关配置与网络'
      return Response.json({error:message},{status:502})
    }
  })
  registerCreationRoutes(deps, register)
  registerGenerationRoutes(deps, register)
  registerAssetRoutes(deps, register)
  registerContentRoutes(deps, register)
  registerGraphicRoutes(deps, register)
  registerPublishRoutes(deps, register)
  registerStorybookRoutes(deps, register)
  registerComicRoutes(deps, register)
  registerGzhRoutes(deps, register)
  registerHotSpotRoutes(deps, register)
  registerInspirationSaveRoutes(deps, register)
  registerMuseRoutes(deps, register)
  if (deps.diehao) registerDiehaoRoutes(deps.diehao, register)
  registerOpenMontageRoutes(deps, register)
  registerCatalogRoutes(deps, register)
  registerEcomRoutes(deps, register)
}
