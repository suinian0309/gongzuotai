import type { Context } from '@deepseek-ai/cordis'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { existsSync, readdirSync, readFileSync, rmSync, statSync } from 'node:fs'
import { isAbsolute, join, resolve } from 'node:path'
import { spawn } from 'node:child_process'
import { PaipiangeDatabase } from './storage/database'
import { StudioWorkspaceRepository } from './storage/StudioWorkspaceRepository'
import { registerStudioAccountHost } from './studioAccount'
import { seedCoupleComicAssets, seedTemplateCovers, downloadMissingBuiltinAssets } from './storage/builtinContent'
import { CreationRepository } from './storage/creationRepository'
import { SettingsRepository } from './storage/SettingsRepository'
import { AssetRepository } from './storage/assetRepository'
import { TemplateRepository } from './storage/templateRepository'
import { InspirationRepository } from './storage/inspirationRepository'
import { PublishRepository } from './storage/publishRepository'
import { TaskRepository } from './storage/taskRepository'
import { GraphicSessionRepository } from './storage/graphicSessionRepository'
import { AnalyticsRepository } from './storage/AnalyticsRepository'
import { ExportService } from './storage/exportService'
import { ImageGenService } from './imagegen/ImageGenService'
import { registerApiRoutes } from './api/routes'
import { createOpenMontageEventsHandler } from './api/routes/openmontage'
import { sendWebResponse, toWebRequest } from './api/webServerAdapter'
import { generateText, generateTextDirect } from './textgen/textGenService'
import type { TextGenRequest } from './textgen/textGenService'
import { providerRouteOf, type LlmService } from './textgen/types'
import { startSse } from './textgen/sse'
import { WechatPublishService } from './publish/WechatPublishService'
import { isStorybookRequest, normalizeTaskOrigin } from './taskOrigin'
import type { BackupPolicy } from './storage/SettingsRepository'
import { GenerationQueue } from './queue/GenerationQueue'
import { registerGenerationHandlers } from './queue/generationHandlers'
import { StorybookRepository } from './storage/StorybookRepository'
import { StorybookService } from './storybook/StorybookService'
import { ComicRepository } from './storage/comicRepository'
import { ComicStyleRepository } from './storage/comicStyleRepository'
import { ComicGenService } from './comicgen/ComicGenService'
import { GzhRepository } from './storage/gzhRepository'
import { GzhPipelineService } from './gzh/GzhPipelineService'
import { HotTopicRepository } from './storage/HotTopicRepository'
import { SavedInspirationRepository } from './storage/SavedInspirationRepository'
import { RedFoxApiClient } from './redfox/RedFoxApiClient'
import { HotSpotService } from './hotspot/HotSpotService'
import { MuseTaskService } from './muse/MuseTaskService'
import { DiehaoBatch } from './muse/DiehaoBatch'
import { EngineManager } from './openmontage/EngineManager'
import { OpenMontageInstaller } from './openmontage/OpenMontageInstaller'
import { OpenMontageLifecycleService } from './openmontage/OpenMontageLifecycleService'
import { OpenMontageBackupService } from './openmontage/OpenMontageBackupService'
import { AgentRunnerError, type AgentRunner } from './openmontage/AgentRunner'
import { HarnessHeadlessAgentRunner } from './openmontage/HarnessHeadlessAgentRunner'
import { OpenMontageLlmAdapter } from './openmontage/OpenMontageLlmAdapter'
import { OpenMontageStageQueue } from './openmontage/OpenMontageStageQueue'
import { OpenMontageDiagnosticsService, OpenMontageResourceGuard } from './openmontage/OpenMontageObservability'
import { PipelineService, UpstreamCapabilityProbe, type CapabilityProbe } from './openmontage/PipelineService'
import { ProjectWorkspaceService } from './openmontage/ProjectWorkspace'
import { ResearchBriefService } from './openmontage/ResearchBrief'
import { ProposalService } from './openmontage/Proposal'
import { ScriptService } from './openmontage/Script'
import { ScenePlanService } from './openmontage/ScenePlan'
import { AssetService } from './openmontage/Asset'
import { EditService } from './openmontage/Edit'
import { ComposeService } from './openmontage/Compose'
import { DeliveryService } from './openmontage/Delivery'
import { ComicMotionRenderer } from './openmontage/ComicMotionRenderer'
import { StorybookMotionRenderer } from './openmontage/StorybookMotionRenderer'
import { GithubPromoRenderer } from './openmontage/GithubPromoRenderer'
import { ReferenceAnalysisService } from './openmontage/ReferenceAnalysisService'
import { ScreenDemoRenderer } from './openmontage/ScreenDemoRenderer'
import { AnimationRenderer } from './openmontage/AnimationRenderer'
import { MediaPipelineRenderer } from './openmontage/MediaPipelineRenderer'
import { ClipPipelineRenderer } from './openmontage/ClipPipelineRenderer'
import { SpokespersonRenderer } from './openmontage/SpokespersonRenderer'
import { LocalizationDubRenderer } from './openmontage/LocalizationDubRenderer'
import { BridgeComposeToolRunner, resolveComposeBridgePaths, type ComposeToolRunner } from './openmontage/ComposeTools'
import { BridgeAssetToolRunner, CompositeAssetToolRunner, LocalSapiAssetToolRunner, type AssetToolRunner } from './openmontage/AssetTools'
import { LocalSapiCapabilityProbe } from './openmontage/LocalSapiCapabilityProbe'
import {
  HostTtsAssetToolRunner,
  HostTtsCapabilityProbe,
  HostTtsNarrationMeasurer,
} from './openmontage/HostTtsProvider'
import { MuseImageCapabilityProbe } from './openmontage/MuseImageCapabilityProbe'
import { MuseImageAssetToolRunner } from './openmontage/MuseImageAssetToolRunner'
import { MuseVideoCapabilityProbe, listMuseVideoConfigs, museVideoProviderId } from './openmontage/MuseVideoCapabilityProbe'
import { MuseVideoAssetToolRunner } from './openmontage/MuseVideoAssetToolRunner'
import { ComfyUiCapabilityProbe } from './openmontage/ComfyUiCapabilityProbe'
import { ComfyUiAssetToolRunner, ComfyUiResourceScheduler } from './openmontage/ComfyUiAssetToolRunner'
import type { ScriptTtsMeasurer } from './openmontage/ScriptTts'
import { StageContextBuilder, type StageContextProvider } from './openmontage/StageContext'
import { VideoProjectRepository } from './storage/videoProjectRepository'

export const name = 'paipiange'

function resolveLocalBridgeDir(directories: ReturnType<EngineManager['getDirectories']>): string {
  const configured = resolveComposeBridgePaths({ env: process.env })
  const usable = (dir: string): boolean => (
    isAbsolute(dir) && existsSync(join(dir, 'bridge', 'openmontage_bridge.py'))
  )
  if (usable(configured)) return configured
  try {
    const pointerFile = join(directories.root, 'bridge-dir.txt')
    if (existsSync(pointerFile)) {
      const value = readFileSync(pointerFile, 'utf8').trim()
      if (value && usable(value)) return value
    }
  } catch { /* fall through to sibling discovery */ }
  let current = process.cwd()
  for (let depth = 0; depth < 4; depth += 1) {
    const parent = resolve(current, '..')
    for (const candidate of [join(parent, 'paipiange-openmontage-bridge'), join(current, 'paipiange-openmontage-bridge')]) {
      if (usable(candidate)) return candidate
    }
    if (parent === current) break
    current = parent
  }
  return configured
}

/**
 * Declare the Harness services this plugin needs:
 * - `webServer`: registers the private `/api/paipiange.*` routes.
 * - `connection`: enforces the host's request/Origin checks on those routes.
 * - `llm`: consumes the user's configured text model for studio generation.
 */
export const inject = ['webServer', 'connection', 'llm']

export interface Config {
  /** Explicit local Harness UI origin for B account OAuth; absent disables the native flow. */
  studioAccountLocalOrigin?: string
  /** Base data directory. The plugin creates a private `paipiange` folder inside it. */
  dataRoot?: string
  /** Absolute path to a PowerShell script that restarts the dsh desktop app. */
  restartScript?: string
  /** Maximum number of durable generation jobs running at the same time. */
  queueConcurrency?: number
  /** OpenMontage feature flag; defaults to enabled with read-only environment diagnostics. */
  openmontageEnabled?: boolean
  /** Optional capability probe override for embedding/testing; defaults to the real upstream registry probe. */
  openmontageCapabilityProbe?: CapabilityProbe
  /** Optional workspace service override for embedding/testing. */
  openmontageWorkspace?: ProjectWorkspaceService
  /** Optional stage context provider override for embedding/testing. */
  openmontageStageContext?: StageContextProvider
  /** Optional research brief service override for embedding/testing. */
  openmontageResearch?: ResearchBriefService
  /** Optional proposal service override for embedding/testing. */
  openmontageProposal?: ProposalService
  /** Optional script service override for embedding/testing. */
  openmontageScript?: ScriptService
  /** Optional scene plan service override for embedding/testing. */
  openmontageScenePlan?: ScenePlanService
  /** Optional asset service override for embedding/testing. */
  openmontageAssets?: AssetService
  /** Optional edit service override for embedding/testing. */
  openmontageEdit?: EditService
  /** Optional compose service override for embedding/testing. */
  openmontageCompose?: ComposeService
  /** Optional delivery service override for embedding/testing. */
  openmontageDelivery?: DeliveryService
  /** Optional comic motion renderer override for embedding/testing. */
  openmontageComicMotion?: ComicMotionRenderer
  /** Optional storybook motion renderer override for embedding/testing. */
  openmontageStorybookMotion?: StorybookMotionRenderer
  /** Optional GitHub promo renderer override for embedding/testing. */
  openmontageGithubPromo?: GithubPromoRenderer
  /** Optional reference video analysis service override for embedding/testing. */
  openmontageReferenceAnalysis?: ReferenceAnalysisService
  /** Optional screen demo renderer override for embedding/testing. */
  openmontageScreenDemo?: ScreenDemoRenderer
  /** Optional animation renderer override for embedding/testing. */
  openmontageAnimation?: AnimationRenderer
  /** Optional media pipeline renderer override for embedding/testing. */
  openmontageMediaPipeline?: MediaPipelineRenderer
  /** Optional clip pipeline renderer override for embedding/testing. */
  openmontageClipPipeline?: ClipPipelineRenderer
  /** Optional spokesperson pipeline renderer override for embedding/testing. */
  openmontageSpokesperson?: SpokespersonRenderer
  /** Optional localization-dub pipeline renderer override for embedding/testing. */
  openmontageLocalizationDub?: LocalizationDubRenderer
  /** Optional compose tool runner override for embedding/testing. */
  openmontageComposeToolRunner?: ComposeToolRunner
  /** Optional asset tool runner override for embedding/testing. */
  openmontageAssetToolRunner?: AssetToolRunner
  /** Optional narration runner override for embedding/testing. */
  openmontageNarrationRunner?: AssetToolRunner
  /** Optional TTS duration measurer override for embedding/testing. */
  openmontageTtsMeasurer?: ScriptTtsMeasurer
  /** Optional OpenMontage stage Agent runner override for embedding/testing. */
  openmontageAgentRunner?: AgentRunner
  /** Optional Harness headless CLI executable override for OpenMontage stage runs. */
  openmontageAgentExecutable?: string
  /** Optional Harness headless CLI entry (`lib/bin.js`) override for OpenMontage stage runs. */
  openmontageAgentEntry?: string
  /** Optional dedicated isolated DSH home for the headless Agent runner. */
  openmontageAgentDshHome?: string
  /** Optional OpenMontage LLM adapter override for embedding/testing. */
  openmontageLlm?: OpenMontageLlmAdapter
  /** Optional OpenMontage local resource guard override for embedding/testing. */
  openmontageResourceGuard?: OpenMontageResourceGuard
}

function resolveDefaultHarnessAgentEntry(): string | undefined {
  const resourcesPath = (process as unknown as { resourcesPath?: string }).resourcesPath
  return resourcesPath
    ? resolve(resourcesPath, 'app.asar', 'dsh', 'node_modules', '@deepseek-ai', 'dsh', 'lib', 'bin.js')
    : undefined
}

/** The official Harness web-server route shape (`kind: 'exact'`). */
interface WebServerService {
  register: (route: { kind: 'exact' | 'prefix'; path: string; handler: (req: IncomingMessage, res: ServerResponse) => void | Promise<void> }) => () => void
}

/** The official Harness connection trust-check surface. */
interface ConnectionService {
  requestRejection?: (request: IncomingMessage) => undefined | unknown
}

type HostContext = Context & { webServer?: WebServerService; connection?: ConnectionService; llm?: LlmService }

/**
 * Initializes private Host storage and registers the full API surface (health,
 * creations CRUD, image-gen config/generate, asset retrieval) through the
 * official `webServer` service, guarded by the `connection` trust check.
 * No unauthenticated data is ever served.
 */
export async function apply(ctx: Context, config: Config = {}) {
  const host = ctx as HostContext
  const webServer = host.webServer
  if (!webServer?.register) {
    // The web-server carrier is mandatory; without it there is no way to expose
    // Host routes to the client, so refuse to activate rather than silently
    // degrade to a storage-only (and unreachable) plugin.
    throw new Error('paipiange: Harness webServer 服务不可用，无法注册 Host API 路由')
  }

  const storage = await PaipiangeDatabase.open({ dataRoot: config.dataRoot })

  const creations = new CreationRepository(storage.db)
  const settings = new SettingsRepository(storage.db)
  const assets = new AssetRepository(storage.db, storage.paths)
  const diehao = new DiehaoBatch(settings, assets, storage.paths.root)
  const templates = new TemplateRepository(storage.db)

  // 幂等地把内置情侣漫画参考图写入素材库，并回填模板封面。
  // 失败不阻断插件启动（仅缺失内置参考图，不影响其他功能）。
  try {
    seedCoupleComicAssets(storage.db, assets, undefined, storage.paths.root)
  } catch {
    // 内置参考图 seed 失败属于非致命问题，忽略并继续启动。
  }

  // 幂等地把内置模板封面图写入素材库，并回填到对应模板。
  try {
    seedTemplateCovers(storage.db, assets, undefined, storage.paths.root)
  } catch {
    // 模板封面 seed 失败属于非致命问题，忽略并继续启动。
  }

  // 后台下载缺失的内置素材（瘦包后资源不再打进 tarball），下载完成后补 seed。
  // 不 await，避免拖慢启动；失败静默，下次启动重试。
  void downloadMissingBuiltinAssets(storage.db, assets, storage.paths.root).catch(() => {})

  try {
    await runAutomaticBackup(storage, settings)
  } catch {
    // 自动备份失败不阻断插件启动；用户仍可在设置中手动创建备份。
  }

  const inspirations = new InspirationRepository(storage.db)
  const savedInspirations = new SavedInspirationRepository(storage.db)
  const publish = new PublishRepository(storage.db)
  const exports = new ExportService(storage.paths)
  const tasks = new TaskRepository(storage.db)
  const graphicSessions = new GraphicSessionRepository(storage.db)
  const analytics = new AnalyticsRepository(storage.db)
  const wechat = new WechatPublishService(() => settings.getWechatChannelConfig())

  // The image-gen service is rebuilt on demand from the latest saved config so
  // a newly saved backend takes effect without a plugin restart.
  const buildImageGen = () =>
    new ImageGenService({
      llm: settings.getLlmImageConfig() ?? undefined,
      comfyui: settings.getComfyUiConfig() ?? undefined,
      backends: settings.listBackendsWithSecrets(),
    })

  const generationQueue = new GenerationQueue(tasks, { concurrency: config.queueConcurrency ?? 2 })
  const storybooks = new StorybookService({
    db: storage.db,
    books: new StorybookRepository(storage.db),
    tasks,
    queue: generationQueue,
    assets,
    settings,
    exports,
    paths: storage.paths,
    llm: host.llm,
  })
  const comicRepo = new ComicRepository(storage.db)
  const comicStyles = new ComicStyleRepository(storage.db)
  const comics = new ComicGenService({
    comics: comicRepo,
    comicStyles,
    assets,
    settings,
    tasks,
    queue: generationQueue,
    paths: storage.paths,
    buildImageGen,
    wechat,
    llm: host.llm,
  })
  const gzhRepo = new GzhRepository(storage.db)
  const hotTopicRepo = new HotTopicRepository(storage.db)
  const redfox = new RedFoxApiClient()
  let hotspotRef: HotSpotService | undefined
  const gzh = new GzhPipelineService({
    repo: gzhRepo,
    creations,
    tasks,
    queue: generationQueue,
    settings,
    buildImageGen,
    assets,
    wechat,
    exports,
    paths: storage.paths,
    llm: host.llm,
    hotspot: () => hotspotRef,
  })
  const hotspot = new HotSpotService({
    repo: hotTopicRepo,
    settings,
    redfox,
    gzh,
  })
  hotspotRef = hotspot
  const museTasks = new MuseTaskService(storage.db, settings, assets)
  const openmontageEngine = config.openmontageEnabled === false
    ? undefined
    : new EngineManager({
        storageRoot: storage.paths.root,
        ...(config.openmontageAgentExecutable ? { agentExecutable: config.openmontageAgentExecutable } : {}),
        ...(config.openmontageAgentEntry ? { agentEntry: config.openmontageAgentEntry } : {}),
      })
  const openmontageInstaller = config.openmontageEnabled === false
    ? undefined
    : new OpenMontageInstaller({ storageRoot: storage.paths.root })
  const openmontageRepo = config.openmontageEnabled === false
    ? undefined
    : new VideoProjectRepository(storage.db)
  const openmontageWorkspace = config.openmontageEnabled === false || !openmontageEngine
    ? undefined
    : config.openmontageWorkspace ?? new ProjectWorkspaceService({ engine: openmontageEngine })
  const openmontageLifecycle = config.openmontageEnabled === false || !openmontageEngine || !openmontageInstaller || !openmontageRepo
    ? undefined
    : new OpenMontageLifecycleService({
        storageRoot: storage.paths.root,
        engine: openmontageEngine,
        installer: openmontageInstaller,
        repo: openmontageRepo,
        ...(openmontageWorkspace ? { workspace: openmontageWorkspace } : {}),
      })
  const openmontageBackups = config.openmontageEnabled === false || !openmontageRepo
    ? undefined
    : new OpenMontageBackupService({
        storageRoot: storage.paths.root,
        repo: openmontageRepo,
        database: storage,
        ...(openmontageWorkspace ? { workspace: openmontageWorkspace } : {}),
      })
  const openmontageLlm = config.openmontageEnabled === false
    ? undefined
    : config.openmontageLlm ?? new OpenMontageLlmAdapter({
        llm: host.llm ?? null,
        settings,
        decisionLogPath: join(storage.paths.root, 'openmontage', 'llm-decisions.jsonl'),
        usageLogPath: join(storage.paths.root, 'openmontage', 'llm-usage.jsonl'),
      })
  const openmontageResourceGuard = config.openmontageEnabled === false || !openmontageRepo
    ? undefined
    : config.openmontageResourceGuard ?? new OpenMontageResourceGuard({
        storageRoot: storage.paths.root,
        targetDir: openmontageEngine?.getDirectories().projects ?? join(storage.paths.root, 'openmontage', 'projects'),
      })
  const openmontageDiagnostics = config.openmontageEnabled === false || !openmontageRepo || !openmontageResourceGuard
    ? undefined
    : new OpenMontageDiagnosticsService({
        repo: openmontageRepo,
        storageRoot: storage.paths.root,
        resourceGuard: openmontageResourceGuard,
        backupsDir: join(storage.paths.root, 'openmontage', 'backups'),
        usageLogPath: openmontageLlm?.getUsageLogPath?.() ?? null,
        ...(openmontageEngine
          ? {
              projectsDir: openmontageEngine.getDirectories().projects,
              exportsDir: openmontageEngine.getDirectories().exports,
              logsDir: openmontageEngine.getDirectories().logs,
            }
          : {}),
      })
  let openmontageStageQueue: OpenMontageStageQueue | undefined
  const openmontagePipeline = config.openmontageEnabled === false || !openmontageEngine
    ? undefined
    : new PipelineService({
        engine: openmontageEngine,
        capabilityProbe: config.openmontageCapabilityProbe
          ?? new MuseVideoCapabilityProbe(
            new MuseImageCapabilityProbe(
              new HostTtsCapabilityProbe(
                new LocalSapiCapabilityProbe(
                  new ComfyUiCapabilityProbe(new UpstreamCapabilityProbe(openmontageEngine), settings, comicRepo),
                ),
                settings,
              ),
              settings,
            ),
            settings,
          ),
        ...(!config.openmontageCapabilityProbe && openmontageRepo
          ? {
              agentProbe: async () => {
                if (!openmontageStageQueue) {
                  return { available: false, reason: '阶段队列尚未初始化' }
                }
                const probe = await openmontageStageQueue.probeRunner()
                return { available: probe.available, reason: probe.reason ?? null }
              },
            }
          : {}),
      })
  const openmontageStageContext = config.openmontageEnabled === false
    ? undefined
    : config.openmontageStageContext
      ?? (openmontageWorkspace && openmontagePipeline
        ? new StageContextBuilder({ workspace: openmontageWorkspace, pipeline: openmontagePipeline })
        : undefined)
  const openmontageResearch = config.openmontageEnabled === false
    ? undefined
    : config.openmontageResearch
      ?? (openmontageRepo && openmontagePipeline && openmontageWorkspace
        ? new ResearchBriefService({ repo: openmontageRepo, pipeline: openmontagePipeline, workspace: openmontageWorkspace })
        : undefined)
  const openmontageProposal = config.openmontageEnabled === false
    ? undefined
    : config.openmontageProposal
      ?? (openmontageRepo && openmontagePipeline && openmontageWorkspace
        ? new ProposalService({
            repo: openmontageRepo,
            pipeline: openmontagePipeline,
            workspace: openmontageWorkspace,
            ...(openmontageResearch ? { research: openmontageResearch } : {}),
          })
        : undefined)
  const openmontageScript = config.openmontageEnabled === false
    ? undefined
    : config.openmontageScript
      ?? (openmontageRepo && openmontagePipeline && openmontageWorkspace && openmontageProposal
        ? new ScriptService({
            repo: openmontageRepo,
            pipeline: openmontagePipeline,
            workspace: openmontageWorkspace,
            proposal: openmontageProposal,
            ...(openmontageResearch ? { research: openmontageResearch } : {}),
            tts: config.openmontageTtsMeasurer ?? new HostTtsNarrationMeasurer(settings),
          })
        : undefined)
  const openmontageScenePlan = config.openmontageEnabled === false
    ? undefined
    : config.openmontageScenePlan
      ?? (openmontageRepo && openmontagePipeline && openmontageWorkspace && openmontageProposal && openmontageScript
        ? new ScenePlanService({
            repo: openmontageRepo,
            pipeline: openmontagePipeline,
            workspace: openmontageWorkspace,
            proposal: openmontageProposal,
            script: openmontageScript,
          })
        : undefined)
  const openmontageAssets = config.openmontageEnabled === false
    ? undefined
    : config.openmontageAssets
      ?? (openmontageRepo && openmontagePipeline && openmontageWorkspace && openmontageProposal && openmontageScript && openmontageScenePlan
        ? (() => {
            let assetToolRunner = config.openmontageAssetToolRunner
            if (!assetToolRunner && openmontageEngine) {
              const runners: AssetToolRunner[] = []
              const directories = openmontageEngine.getDirectories()
              const bridgeDir = resolveLocalBridgeDir(directories)
              let projectsDir: string | null = null
              try { projectsDir = openmontageWorkspace.getProjectsRoot() } catch { projectsDir = directories.projects }
              const bridgeScript = join(bridgeDir, 'bridge', 'openmontage_bridge.py')
              if (projectsDir && existsSync(bridgeScript) && existsSync(join(directories.engine, 'repo'))) {
                runners.push(new BridgeAssetToolRunner({
                  bridgeDir,
                  engineRoot: directories.engine,
                  projectsDir,
                  engineCommit: directories.engine.split(/[\\/]/).pop() ?? '',
                }))
              }
              runners.push(new MuseImageAssetToolRunner({
                settings,
                museTasks,
                assets,
              }))
              runners.push(new MuseVideoAssetToolRunner({
                settings,
                museTasks,
                assets,
              }))
              runners.push(new ComfyUiAssetToolRunner({
                settings,
                workflows: comicRepo,
                scheduler: new ComfyUiResourceScheduler(),
              }))
              if (runners.length > 0) assetToolRunner = new CompositeAssetToolRunner(runners)
            }
            return new AssetService({
              repo: openmontageRepo,
              pipeline: openmontagePipeline,
              workspace: openmontageWorkspace,
              proposal: openmontageProposal,
              script: openmontageScript,
              scenePlan: openmontageScenePlan,
              ...(assetToolRunner ? { assetToolRunner } : {}),
              narrationRunner: config.openmontageNarrationRunner ?? new HostTtsAssetToolRunner(settings),
            })
          })()
        : undefined)
  const openmontageEdit = config.openmontageEnabled === false
    ? undefined
    : config.openmontageEdit
      ?? (openmontageRepo && openmontagePipeline && openmontageWorkspace && openmontageProposal && openmontageScript && openmontageScenePlan && openmontageAssets
        ? new EditService({
            repo: openmontageRepo,
            pipeline: openmontagePipeline,
            workspace: openmontageWorkspace,
            proposal: openmontageProposal,
            script: openmontageScript,
            scenePlan: openmontageScenePlan,
            assetService: openmontageAssets,
          })
        : undefined)
  const openmontageCompose = config.openmontageEnabled === false
    ? undefined
    : config.openmontageCompose
      ?? (openmontageRepo && openmontagePipeline && openmontageWorkspace && openmontageProposal && openmontageScript && openmontageScenePlan && openmontageAssets && openmontageEdit
        ? (() => {
            let toolRunner = config.openmontageComposeToolRunner
            if (!toolRunner && openmontageEngine) {
              const directories = openmontageEngine.getDirectories()
              const bridgeDir = resolveLocalBridgeDir(directories)
              let projectsDir: string | null = null
              try { projectsDir = openmontageWorkspace.getProjectsRoot() } catch { projectsDir = directories.projects }
              const bridgeScript = join(bridgeDir, 'bridge', 'openmontage_bridge.py')
              if (projectsDir && existsSync(bridgeScript) && existsSync(join(directories.engine, 'repo'))) {
                toolRunner = new BridgeComposeToolRunner({
                  bridgeDir,
                  engineRoot: directories.engine,
                  projectsDir,
                  engineCommit: openmontageEngine.getDirectories().engine.split(/[\\/]/).pop() ?? '',
                })
              }
            }
            return new ComposeService({
              repo: openmontageRepo,
              pipeline: openmontagePipeline,
              workspace: openmontageWorkspace,
              proposal: openmontageProposal,
              script: openmontageScript,
              scenePlan: openmontageScenePlan,
              assetService: openmontageAssets,
              editService: openmontageEdit,
              ...(toolRunner ? { toolRunner } : {}),
            })
          })()
        : undefined)
  const openmontageDelivery = config.openmontageEnabled === false
    ? undefined
    : config.openmontageDelivery
      ?? (openmontageRepo && openmontageWorkspace && openmontageCompose && openmontageEdit
        ? new DeliveryService({
            repo: openmontageRepo,
            workspace: openmontageWorkspace,
            compose: openmontageCompose,
            edit: openmontageEdit,
            assets,
            exportsRoot: storage.paths.exports,
          })
        : undefined)
  const openmontageComicMotion = config.openmontageEnabled === false
    ? undefined
    : config.openmontageComicMotion
      ?? (openmontageRepo && openmontageWorkspace
        ? (() => {
            const museConfigs = listMuseVideoConfigs(settings)
            const firstMuse = museConfigs[0]
            return new ComicMotionRenderer({
              repo: openmontageRepo,
              workspace: openmontageWorkspace,
              assets,
              narrationRunner: new LocalSapiAssetToolRunner(),
              videoRunner: firstMuse ? new MuseVideoAssetToolRunner({ settings, museTasks, assets }) : null,
              museProvider: firstMuse ? museVideoProviderId(firstMuse.backendId) : null,
            })
          })()
        : undefined)
  const openmontageStorybookMotion = config.openmontageEnabled === false
    ? undefined
    : config.openmontageStorybookMotion
      ?? (openmontageRepo && openmontageWorkspace
        ? (() => {
            const museConfigs = listMuseVideoConfigs(settings)
            const firstMuse = museConfigs[0]
            return new StorybookMotionRenderer({
              repo: openmontageRepo,
              workspace: openmontageWorkspace,
              assets,
              narrationRunner: new LocalSapiAssetToolRunner(),
              videoRunner: firstMuse ? new MuseVideoAssetToolRunner({ settings, museTasks, assets }) : null,
              museProvider: firstMuse ? museVideoProviderId(firstMuse.backendId) : null,
            })
          })()
        : undefined)
  const openmontageGithubPromo = config.openmontageEnabled === false
    ? undefined
    : config.openmontageGithubPromo
      ?? (openmontageRepo && openmontageWorkspace
        ? new GithubPromoRenderer({
            repo: openmontageRepo,
            workspace: openmontageWorkspace,
            assets,
          })
        : undefined)
  const openmontageReferenceAnalysis = config.openmontageEnabled === false
    ? undefined
    : config.openmontageReferenceAnalysis
      ?? (openmontageRepo && openmontageWorkspace
        ? new ReferenceAnalysisService({
            repo: openmontageRepo,
            workspace: openmontageWorkspace,
            assets,
          })
        : undefined)
  const openmontageScreenDemo = config.openmontageEnabled === false
    ? undefined
    : config.openmontageScreenDemo
      ?? (openmontageRepo && openmontageWorkspace
        ? new ScreenDemoRenderer({
            repo: openmontageRepo,
            workspace: openmontageWorkspace,
            assets,
          })
        : undefined)
  const openmontageAnimation = config.openmontageEnabled === false
    ? undefined
    : config.openmontageAnimation
      ?? (openmontageRepo && openmontageWorkspace
        ? new AnimationRenderer({
            repo: openmontageRepo,
            workspace: openmontageWorkspace,
            assets,
          })
        : undefined)
  const openmontageMediaPipeline = config.openmontageEnabled === false
    ? undefined
    : config.openmontageMediaPipeline
      ?? (openmontageRepo && openmontageWorkspace
        ? new MediaPipelineRenderer({
            repo: openmontageRepo,
            workspace: openmontageWorkspace,
            assets,
          })
        : undefined)
  const openmontageClipPipeline = config.openmontageEnabled === false
    ? undefined
    : config.openmontageClipPipeline
      ?? (openmontageRepo && openmontageWorkspace
        ? new ClipPipelineRenderer({
            repo: openmontageRepo,
            workspace: openmontageWorkspace,
            assets,
          })
        : undefined)
  const openmontageSpokesperson = config.openmontageEnabled === false
    ? undefined
    : config.openmontageSpokesperson
      ?? (openmontageRepo && openmontageWorkspace
        ? new SpokespersonRenderer({
            repo: openmontageRepo,
            workspace: openmontageWorkspace,
            assets,
          })
        : undefined)
  const openmontageLocalizationDub = config.openmontageEnabled === false
    ? undefined
    : config.openmontageLocalizationDub
      ?? (openmontageRepo && openmontageWorkspace
        ? new LocalizationDubRenderer({
            repo: openmontageRepo,
            workspace: openmontageWorkspace,
            assets,
            settings,
          })
        : undefined)
  openmontageStageQueue = config.openmontageEnabled === false || !openmontageRepo    ? undefined
    : new OpenMontageStageQueue({
        repo: openmontageRepo,
        tasks,
        runner: config.openmontageAgentRunner ?? new HarnessHeadlessAgentRunner({
          executable: config.openmontageAgentExecutable ?? process.execPath,
          entry: config.openmontageAgentEntry ?? resolveDefaultHarnessAgentEntry(),
          ...(openmontageWorkspace
            ? {
                workspaceRootFor: (input) => {
                  try {
                    return openmontageWorkspace.getProjectDir(input.projectId)
                  } catch (cause) {
                    throw new AgentRunnerError(
                      'AGENT_WORKSPACE_UNAVAILABLE',
                      cause instanceof Error ? cause.message : String(cause),
                      false,
                    )
                  }
                },
              }
            : { projectsRoot: openmontageEngine?.getDirectories().projects }),
          ...(openmontageEngine ? { engineRepoDir: openmontageEngine.getDirectories().repo } : {}),
          ...(config.openmontageAgentDshHome ? { dshHomeDir: config.openmontageAgentDshHome } : {}),
        }),
        ...(openmontageStageContext ? { contextProvider: openmontageStageContext } : {}),
        ...(openmontageResourceGuard ? { resourceGuard: openmontageResourceGuard } : {}),
      })
  registerGenerationHandlers(generationQueue, { assets, settings, buildImageGen, llm: host.llm, storybooks, comics, gzh, muse: museTasks })
  const detachOpenMontageStageQueue = openmontageStageQueue?.attach(generationQueue)
  generationQueue.onTaskChange(() => {
    storybooks.reconcile()
    comics.reconcile()
    gzh.reconcile()
  })

  // Trust gate: when the `connection` service exposes `requestRejection`, use it
  // to reject any request the host does not trust. When absent, fall back to the
  // host's own carrier-level checks (do not open a bare public route).
  //
  // NOTE: `requestRejection` is an instance method on the `HostConnectionService`
  // and reads `this.trustedHosts` / `this.browserAuth`. It MUST stay bound to the
  // service instance — detaching it (`const trust = host.connection.requestRejection`)
  // makes `this` undefined in strict ESM and throws a TypeError on every request,
  // which the webserver surfaces as an empty 400. Bind it here once.
  const trust = host.connection?.requestRejection?.bind(host.connection)

  const disposers: Array<() => void> = []

  try {
    disposers.push(
      webServer.register({
        kind: 'exact',
        path: '/api/paipiange.health',
        async handler(req, res) {
          if (trust) {
            const rejection = trust(req)
            if (rejection !== undefined) {
              res.statusCode = 401
              res.end(JSON.stringify({ error: '未授权' }))
              return
            }
          }
          await sendWebResponse(
            res,
            Response.json(
              { ok: true, schema: 'v1', database: storage.paths.database },
              { headers: { 'Cache-Control': 'no-store' } },
            ),
          )
        },
      }),
    )

    // ---- Backups: create / list / download (private data safety net) ----

    disposers.push(
      webServer.register({
        kind: 'exact',
        path: '/api/paipiange.backup.policy',
        async handler(req, res) {
          if (trust) {
            const rejection = trust(req)
            if (rejection !== undefined) {
              await sendWebResponse(res, Response.json({ error: '未授权' }, { status: 401 }))
              return
            }
          }
          if (req.method === 'GET') {
            await sendWebResponse(res, Response.json({ policy: settings.getBackupPolicy() }))
            return
          }
          if (req.method !== 'PATCH') {
            await sendWebResponse(res, Response.json({ error: '方法不允许' }, { status: 405 }))
            return
          }
          const request = await toWebRequest(req)
          const body = await request.json().catch(() => null) as Partial<BackupPolicy> | null
          if (!body) {
            await sendWebResponse(res, Response.json({ error: '请求体无效' }, { status: 400 }))
            return
          }
          await sendWebResponse(res, Response.json({ policy: settings.setBackupPolicy(body) }))
        },
      }),
    )

    // ---- Home carousel: get / set the home page hero carousel images ----

    disposers.push(
      webServer.register({
        kind: 'exact',
        path: '/api/paipiange.home.carousel',
        async handler(req, res) {
          if (trust) {
            const rejection = trust(req)
            if (rejection !== undefined) {
              await sendWebResponse(res, Response.json({ error: '未授权' }, { status: 401 }))
              return
            }
          }
          if (req.method === 'GET') {
            await sendWebResponse(res, Response.json({ carousel: settings.getHomeCarousel() }))
            return
          }
          if (req.method !== 'PATCH') {
            await sendWebResponse(res, Response.json({ error: '方法不允许' }, { status: 405 }))
            return
          }
          const request = await toWebRequest(req)
          const body = await request.json().catch(() => null) as Partial<{ assetIds: string[]; intervalMs: number; includeDefault: boolean }> | null
          if (!body) {
            await sendWebResponse(res, Response.json({ error: '请求体无效' }, { status: 400 }))
            return
          }
          const carousel = settings.setHomeCarousel(body)
          await sendWebResponse(res, Response.json({ carousel }))
        },
      }),
    )

    // Create a consistent SQLite backup snapshot.
    disposers.push(
      webServer.register({
        kind: 'exact',
        path: '/api/paipiange.backup',
        async handler(req, res) {
          if (trust) {
            const rejection = trust(req)
            if (rejection !== undefined) {
              await sendWebResponse(res, Response.json({ error: '未授权' }, { status: 401 }))
              return
            }
          }
          if (req.method !== 'POST') {
            await sendWebResponse(res, Response.json({ error: '方法不允许' }, { status: 405 }))
            return
          }
          try {
            const backup = await storage.createBackup()
            const sizeBytes = statSync(backup.path).size
            await sendWebResponse(res, Response.json({ backup: { filename: backup.filename, sizeBytes } }))
          } catch (error) {
            await sendWebResponse(res, Response.json({ error: error instanceof Error ? error.message : String(error) }, { status: 500 }))
          }
        },
      }),
    )

    // List existing backup snapshots (newest first).
    disposers.push(
      webServer.register({
        kind: 'exact',
        path: '/api/paipiange.backups',
        async handler(req, res) {
          if (trust) {
            const rejection = trust(req)
            if (rejection !== undefined) {
              await sendWebResponse(res, Response.json({ error: '未授权' }, { status: 401 }))
              return
            }
          }
          try {
            const files = readdirSync(storage.paths.backups)
              .filter((name) => name.endsWith('.sqlite'))
              .map((name) => {
                const full = join(storage.paths.backups, name)
                const stat = statSync(full)
                return { filename: name, sizeBytes: stat.size, createdAt: stat.mtime.toISOString() }
              })
              .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
            await sendWebResponse(res, Response.json({ backups: files }))
          } catch (error) {
            await sendWebResponse(res, Response.json({ error: error instanceof Error ? error.message : String(error) }, { status: 500 }))
          }
        },
      }),
    )

    // Download a backup snapshot by filename (sandboxed to the backups dir).
    disposers.push(
      webServer.register({
        kind: 'exact',
        path: '/api/paipiange.backup.download',
        async handler(req, res) {
          if (trust) {
            const rejection = trust(req)
            if (rejection !== undefined) {
              await sendWebResponse(res, Response.json({ error: '未授权' }, { status: 401 }))
              return
            }
          }
          const request = await toWebRequest(req)
          const filename = new URL(request.url).searchParams.get('filename') ?? ''
          // Guard against path traversal; only a bare basename is allowed.
          if (!filename || filename.includes('/') || filename.includes('\\') || !filename.endsWith('.sqlite')) {
            await sendWebResponse(res, Response.json({ error: '无效的文件名' }, { status: 400 }))
            return
          }
          try {
            const full = join(storage.paths.backups, filename)
            const buffer = readFileSync(full)
            await sendWebResponse(
              res,
              new Response(new Uint8Array(buffer), {
                headers: {
                  'Content-Type': 'application/octet-stream',
                  'Content-Disposition': `attachment; filename*=UTF-8''${encodeURIComponent(filename)}`,
                  'Cache-Control': 'no-store',
                },
              }),
            )
          } catch {
            await sendWebResponse(res, Response.json({ error: '备份不存在' }, { status: 404 }))
          }
        },
      }),
    )

    // Restore a backup snapshot over the live database (replaces current data).
    disposers.push(
      webServer.register({
        kind: 'exact',
        path: '/api/paipiange.backup.restore',
        async handler(req, res) {
          if (trust) {
            const rejection = trust(req)
            if (rejection !== undefined) {
              await sendWebResponse(res, Response.json({ error: '未授权' }, { status: 401 }))
              return
            }
          }
          if (req.method !== 'POST') {
            await sendWebResponse(res, Response.json({ error: '方法不允许' }, { status: 405 }))
            return
          }
          try {
            const request = await toWebRequest(req)
            const body = await request.json().catch(() => null) as { filename?: string } | null
            const result = await storage.restoreBackup(body?.filename?.trim() ?? '')
            await sendWebResponse(res, Response.json({ ok: true, ...result }))
          } catch (error) {
            await sendWebResponse(res, Response.json({ error: error instanceof Error ? error.message : String(error) }, { status: 500 }))
          }
        },
      }),
    )

    // Restart the dsh desktop app (used after a backup restore so the restored
    // database takes effect). Spawns a detached PowerShell that tears down the
    // browser process and relaunches via the desktop shortcut.
    disposers.push(
      webServer.register({
        kind: 'exact',
        path: '/api/paipiange.app.restart',
        async handler(req, res) {
          if (trust) {
            const rejection = trust(req)
            if (rejection !== undefined) {
              await sendWebResponse(res, Response.json({ error: '未授权' }, { status: 401 }))
              return
            }
          }
          if (req.method !== 'POST') {
            await sendWebResponse(res, Response.json({ error: '方法不允许' }, { status: 405 }))
            return
          }
          const script = config.restartScript?.trim() || process.env.PAIPIANGE_RESTART_SCRIPT?.trim() || ''
          if (!script || !existsSync(script)) {
            await sendWebResponse(res, Response.json({ error: '未配置可用的重启脚本，请手动重启 Harness，或在插件配置中设置 restartScript' }, { status: 500 }))
            return
          }
          await sendWebResponse(res, Response.json({ ok: true }))
          // Defer so the response flushes before the process is torn down.
          setTimeout(() => {
            const child = spawn('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', script], {
              detached: true,
              stdio: 'ignore',
              windowsHide: true,
            })
            child.unref()
          }, 300)
        },
      }),
    )

    // Text-gen provider discovery: list the routes the Harness `llm` service has
    // registered so the client can offer a picker instead of a free-text field.
    disposers.push(
      webServer.register({
        kind: 'exact',
        path: '/api/paipiange.video.styles',
        async handler(req, res) {
          if (trust) {
            const rejection = trust(req)
            if (rejection !== undefined) {
              await sendWebResponse(res, Response.json({ error: '未授权' }, { status: 401 }))
              return
            }
          }
          // 返回风格资产库（分类 + 风格元信息），供前端视频风格选择器消费。
          const { listCategories, listStyles } = await import('./videogen/styles/index')
          const categories = listCategories()
          const styles = listStyles().map((s) => ({
            id: s.id,
            en: s.en,
            cn: s.cn,
            category: s.category,
            essence: s.essence,
          }))
          await sendWebResponse(res, Response.json({ categories, styles }))
        },
      }),
    )

    disposers.push(
      webServer.register({
        kind: 'exact',
        path: '/api/paipiange.textgen.providers',
        async handler(req, res) {
          if (trust) {
            const rejection = trust(req)
            if (rejection !== undefined) {
              await sendWebResponse(res, Response.json({ error: '未授权' }, { status: 401 }))
              return
            }
          }
          const llm = host.llm
          if (!llm || typeof llm.listProviders !== 'function') {
            await sendWebResponse(res, Response.json({ providers: [], models: {} }))
            return
          }
          const providers = llm.listProviders().map((p) => providerRouteOf(p)).filter(Boolean)
          // Best-effort model discovery per provider; ignore failures so a
          // provider with a slow catalog does not block the picker.
          const models: Record<string, string[]> = {}
          if (typeof llm.listModels === 'function') {
            await Promise.all(
              providers.map(async (provider) => {
                try {
                  models[provider] = (await llm.listModels!(provider)).map((m) => m.id)
                } catch {
                  models[provider] = []
                }
              }),
            )
          }
          await sendWebResponse(res, Response.json({ providers, models }))
        },
      }),
    )

    // Text generation: consume the Harness `llm` service and stream deltas back
    // over SSE. This route is registered separately because it does not return a
    // single buffered Response — it owns the response for the stream's lifetime.
    disposers.push(
      webServer.register({
        kind: 'exact',
        path: '/api/paipiange.textgen.generate',
        async handler(req, res) {
          if (trust) {
            const rejection = trust(req)
            if (rejection !== undefined) {
              await sendWebResponse(res, Response.json({ error: '未授权' }, { status: 401 }))
              return
            }
          }
          if (req.method !== 'POST') {
            await sendWebResponse(res, Response.json({ error: '方法不允许' }, { status: 405 }))
            return
          }
          const send = startSse(res)
          let task: ReturnType<TaskRepository['start']> | null = null
          try {
            const request = await toWebRequest(req)
            const body = await request.json().catch(() => null) as (TextGenRequest & { baseUrl?: string; apiKey?: string; backendId?: string; origin?: unknown; clientRequestId?: string }) | null
            if (!body || !body.topic) {
              send('error', { message: '缺少 topic' })
              send('done', '')
              return
            }

            if (isStorybookRequest(body)) {
              send('error', { message: '童话书生成必须使用专属接口' })
              send('done', '')
              return
            }

            // Record this generation attempt (success or failure) for later review.
            task = tasks.start({
              kind: 'text',
              clientRequestId: body.clientRequestId,
              modelId: body.model?.trim() || null,
              input: {
                studio: body.studio,
                topic: body.topic,
                style: body.style,
                requirement: body.requirement,
                provider: body.provider,
                model: body.model,
                backendId: body.backendId,
                direct: !!(body.baseUrl?.trim()),
                origin: normalizeTaskOrigin(body.origin),
              },
            })

            // Resolve the full backend config (with secrets) when the client
            // references a saved text backend by id. This keeps apiKey host-side.
            let directBaseUrl = body.baseUrl?.trim().replace(/\/+$/, '') || ''
            let directApiKey = body.apiKey?.trim() ?? ''
            let directModel = body.model?.trim() ?? ''
            if (body.backendId) {
              const backend = settings.listBackendsWithSecrets().find((b) => b.id === body.backendId)
              if (backend?.kind === 'llm-text' && backend.text) {
                directBaseUrl = backend.text.baseUrl?.trim().replace(/\/+$/, '') || ''
                directApiKey = backend.text.apiKey ?? ''
                // Prefer the client-chosen model; fall back to the backend default.
                if (!directModel) directModel = backend.text.model
              }
            }

            // Direct mode: a third-party OpenAI-compatible endpoint was supplied
            // (via a custom text backend). Bypass the Harness `llm` service.
            if (directBaseUrl) {
              if (!directModel) {
                send('error', { message: '直连文字后端缺少模型名' })
                send('done', '')
                return
              }
              const result = await generateTextDirect(
                { baseUrl: directBaseUrl, apiKey: directApiKey, model: directModel },
                body,
                {
                  signal: request.signal,
                  onDelta: (delta) => send('delta', delta),
                },
              )
              tasks.markSuccess(task!.id, {
                text: result.text,
                usage: result.usage,
                finishReason: result.finishReason,
                elapsedMs: task.startedAt ? Date.now() - new Date(task.startedAt).getTime() : 0,
              }, directModel)
              send('usage', result.usage)
              send('finish', { reason: result.finishReason })
              send('done', '')
              return
            }

            const llm = host.llm
            if (!llm || typeof llm.prepareCall !== 'function') {
              send('error', { message: 'Harness 文本模型服务未就绪，请先在 Harness 中配置模型' })
              send('done', '')
              return
            }
            // Fall back to the saved text-gen config when the client omits them.
            const defaults = settings.getTextGenConfig()
            let provider = body.provider?.trim() || ''
            let model = directModel
            // If no explicit provider, prefer a saved one that still exists; if the
            // saved default is stale (e.g. `deepseek-official` with no such route),
            // fall back to the first registered route so generation can still run.
            if (!provider) provider = defaults.provider
            if (typeof llm.listProviders === 'function') {
              const available = llm.listProviders().map((p) => providerRouteOf(p)).filter(Boolean)
              if (!available.includes(provider)) {
                provider = available[0] ?? provider
                model = ''
              }
            }
            if (!model) model = defaults.model
            if (!provider) {
              send('error', { message: 'Harness 尚未配置任何可用的文本模型 Provider' })
              send('done', '')
              return
            }
            const resolved: TextGenRequest = {
              ...body,
              provider,
              model,
            }
            const result = await generateText(llm, resolved, {
              signal: request.signal,
              onDelta: (delta) => send('delta', delta),
            })
            tasks.markSuccess(task!.id, {
              text: result.text,
              usage: result.usage,
              finishReason: result.finishReason,
              elapsedMs: task.startedAt ? Date.now() - new Date(task.startedAt).getTime() : 0,
            }, model)
            send('usage', result.usage)
            send('finish', { reason: result.finishReason })
            send('done', '')
          } catch (error) {
            // Record the failure, then forward the message to the client.
            const message = error instanceof Error ? error.message : String(error)
            if (task) {
              try {
                if (/取消|aborted/i.test(message)) tasks.markCancelled(task.id)
                else tasks.markFailed(task.id, 'textgen', message, {
                  elapsedMs: task.startedAt ? Date.now() - new Date(task.startedAt).getTime() : 0,
                })
              } catch {
                // task recording must never break the stream
              }
            }
            // Some errors arrive after headers are already flushed; guard the
            // write and fall back to closing the stream.
            try {
              send('error', { message })
              send('done', '')
            } catch {
              res.end()
            }
          }
        },
      }),
    )

    // ---- Video generation (local: LLM → HTML → headless render → FFmpeg) ----
    // Streams progress over SSE and saves the finished MP4 as a host asset.
    disposers.push(
      webServer.register({
        kind: 'exact',
        path: '/api/paipiange.video.generate',
        async handler(req, res) {
          if (trust) {
            const rejection = trust(req)
            if (rejection !== undefined) {
              await sendWebResponse(res, Response.json({ error: '未授权' }, { status: 401 }))
              return
            }
          }
          if (req.method !== 'POST') {
            await sendWebResponse(res, Response.json({ error: '方法不允许' }, { status: 405 }))
            return
          }
          const send = startSse(res)
          const request = await toWebRequest(req)
          const body = await request.json().catch(() => null) as {
            topic?: string
            subtitle?: string
            style?: string
            styleId?: string
            multiScene?: boolean
            sceneCount?: number
            voice?: string
            ttsProxy?: string
            music?: boolean
            aspectRatio?: '16:9' | '9:16' | '1:1'
            durationSec?: number
            fps?: number
            provider?: string
            model?: string
            backendId?: string
            engine?: 'llm' | 'comfyui' | 'remotion' | 'muse2api'
            remotionStyle?: string
            remotionBgmMode?: string
            remotionVoiceId?: string
            remotionQuality?: string
            baseUrl?: string
            apiKey?: string
            sourceCreationId?: string
            origin?: unknown
            clientRequestId?: string
          } | null
          if (!body || !body.topic?.trim()) {
            send('error', { message: '缺少主题文案 topic' })
            send('done', '')
            return
          }

          if (isStorybookRequest(body)) {
            send('error', { message: '童话书生成必须使用专属接口' })
            send('done', '')
            return
          }
          // Muse2API 远程视频只走 enqueue + 状态查询路径；SSE 直连入口明确拒绝，
          // 避免同一请求被提交两次（SSE 和 enqueue 各一次）。
          if (body.engine === 'muse2api') {
            send('error', { message: 'Muse2API 远程视频请使用任务队列入口（AI 视频页选择 Muse 后端后提交），本直连入口不支持' })
            send('done', '')
            return
          }
          let task: ReturnType<TaskRepository['start']> | null = null
          try {
            const engine: 'llm' | 'comfyui' | 'remotion' =
              body.engine === 'comfyui' ? 'comfyui' : body.engine === 'remotion' ? 'remotion' : 'llm'

            // Resolve the ComfyUI backend config when engine=comfyui.
            let comfyuiConfig: { server: string; checkpoint?: string; unet?: string; clip?: string; vae?: string } | undefined
            if (engine === 'comfyui') {
              const backend = settings.listBackendsWithSecrets().find((b) => b.kind === 'comfyui' && (!body.backendId || b.id === body.backendId))
              if (backend?.comfyui?.server) {
                comfyuiConfig = backend.comfyui
              } else if (settings.getComfyUiConfig()) {
                comfyuiConfig = settings.getComfyUiConfig() ?? undefined
              }
              if (!comfyuiConfig?.server) {
                send('error', { message: '未找到已配置的 ComfyUI 后端，请先在设置中心添加 ComfyUI' })
                send('done', '')
                return
              }
            }

            const llm = host.llm
            if (engine === 'llm' && (!llm || typeof llm.prepareCall !== 'function')) {
              send('error', { message: 'Harness 文本模型服务未就绪，请先在 Harness 中配置模型' })
              send('done', '')
              return
            }

            task = tasks.start({
              kind: 'video',
              clientRequestId: body.clientRequestId,
              creationId: body.sourceCreationId ?? null,
              modelId: body.model?.trim() || null,
              input: {
                topic: body.topic.trim(),
                subtitle: body.subtitle?.trim() ?? '',
                style: body.style?.trim() ?? '',
                aspectRatio: body.aspectRatio ?? '16:9',
                durationSec: body.durationSec ?? 5,
                fps: body.fps ?? 24,
                provider: body.provider ?? '',
                model: body.model ?? '',
                backendId: body.backendId ?? '',
                engine,
                origin: normalizeTaskOrigin(body.origin),
              },
            })

            // Resolve provider/model: prefer saved text-gen config when omitted.
            const defaults = settings.getTextGenConfig()
            let provider = body.provider?.trim() || defaults.provider
            let model = body.model?.trim() || defaults.model
            if (engine === 'llm' && llm && typeof llm.listProviders === 'function') {
              const available = llm.listProviders().map((p) => providerRouteOf(p)).filter(Boolean)
              if (!available.includes(provider)) {
                provider = available[0] ?? provider
                model = ''
              }
            }
            if (engine === 'llm' && !provider) {
              send('error', { message: 'Harness 尚未配置任何可用的文本模型 Provider' })
              send('done', '')
              return
            }

            const { generateVideo } = await import('./videogen/videoGenService')
            const result = await generateVideo(
              llm,
              {
                topic: body.topic.trim(),
                subtitle: body.subtitle?.trim(),
                style: body.style?.trim(),
                styleId: body.styleId?.trim(),
                multiScene: body.multiScene === true,
                sceneCount: body.sceneCount,
                voice: body.voice?.trim() || undefined,
                ttsProxy: body.ttsProxy?.trim() || undefined,
                music: body.music,
                aspectRatio: body.aspectRatio,
                durationSec: body.durationSec,
                fps: body.fps,
                provider,
                model,
                engine,
                comfyui: comfyuiConfig,
                remotionStyle: body.remotionStyle?.trim() || undefined,
                remotionBgmMode: body.remotionBgmMode?.trim() || undefined,
                remotionVoiceId: body.remotionVoiceId?.trim() || undefined,
                remotionQuality: body.remotionQuality?.trim() || undefined,
              },
              {
                signal: request.signal,
                onProgress: (p) => {
                  switch (p.stage) {
                    case 'coding':
                      send('progress', { stage: 'coding', message: p.message })
                      break
                    case 'repair':
                      send('progress', { stage: 'repair', round: p.round, message: p.message })
                      break
                    case 'render':
                      send('progress', { stage: 'render', frame: p.frame, total: p.total })
                      break
                    case 'comfy':
                      send('progress', { stage: 'comfy', frame: p.frame, total: p.total })
                      break
                    case 'scene':
                      send('progress', { stage: 'scene', scene: p.scene, total: p.total, message: p.message })
                      break
                    case 'encode':
                      send('progress', { stage: 'encode', message: p.message })
                      break
                    case 'done':
                      send('progress', { stage: 'done', message: p.message })
                      break
                  }
                },
              },
            )

            // Persist the MP4 as a host asset so the client can reference/download it.
            const asset = assets.save({
              kind: 'file',
              name: `video-${Date.now()}.mp4`,
              mimeType: 'video/mp4',
              data: result.mp4,
              width: result.width,
              height: result.height,
              sourceCreationId: body.sourceCreationId ?? null,
            })

            tasks.markSuccess(
              task.id,
              {
                assetId: asset.id,
                width: result.width,
                height: result.height,
                fps: result.fps,
                totalFrames: result.totalFrames,
                usedFallback: result.usedFallback,
                rounds: result.rounds,
                elapsedMs: task.startedAt ? Date.now() - new Date(task.startedAt).getTime() : 0,
              },
              model,
            )
            send('result', { assetId: asset.id, width: result.width, height: result.height, fps: result.fps, usedFallback: result.usedFallback })
            send('done', '')
          } catch (error) {
            const message = error instanceof Error ? error.message : String(error)
            if (task) {
              try {
                if (/取消|aborted/i.test(message)) tasks.markCancelled(task.id)
                else tasks.markFailed(task.id, 'videogen', message, {
                  elapsedMs: task.startedAt ? Date.now() - new Date(task.startedAt).getTime() : 0,
                })
              } catch {
                // recording must not mask the real error
              }
            }
            send('error', { message })
            send('done', '')
          }
        },
      }),
    )

    // The new workspace and account bridge are optional. Never disturb the original workshop on failure.
    let studioWorkspace:StudioWorkspaceRepository|undefined
    if(!trust){
      // This host cannot authenticate workspace access. Only advertise the
      // absence of the feature. Never expose SQLite or register a write route.
      disposers.push(webServer.register({
        kind:'exact',path:'/api/paipiange.studio.workspace',
        async handler(_req,res){
          await sendWebResponse(res,Response.json({code:'STUDIO_DEVICE_ONLY',error:'当前宿主仅支持浏览器本地存储'},{status:501,headers:{'Cache-Control':'no-store'}}))
        },
      }))
    }
    if(trust)try{studioWorkspace=new StudioWorkspaceRepository(storage.db)}catch{/* client preserves a local recovery copy */}
    try{
      disposers.push(registerStudioAccountHost({register:(path,handler)=>webServer.register({kind:'exact',path,handler}),localOrigin:config.studioAccountLocalOrigin,isAuthorizedLocalClient:trust?req=>trust(req)===undefined:undefined}))
    }catch{/* no account route is usable when registration failed */}
    registerApiRoutes(
      { studioWorkspace, creations, settings, diehao, assets, templates, inspirations, savedInspirations, publish, exports, tasks, queue: generationQueue, graphicSessions, storybooks, comics, comicRepo, gzh, hotspot, analytics, wechat, buildImageGen, llm: host.llm, openmontageEngine, openmontageInstaller, openmontageRepo, openmontageStageQueue, openmontagePipeline, openmontageWorkspace, openmontageLifecycle, openmontageBackups, openmontageResearch, openmontageProposal, openmontageScript, openmontageScenePlan, openmontageAssets, openmontageEdit, openmontageCompose, openmontageDelivery, openmontageComicMotion, openmontageStorybookMotion, openmontageGithubPromo, openmontageReferenceAnalysis, openmontageScreenDemo, openmontageAnimation, openmontageMediaPipeline, openmontageClipPipeline, openmontageSpokesperson, openmontageLocalizationDub, openmontageLlm, openmontageResourceGuard, openmontageDiagnostics },
      (path, methods, handler) => {
        disposers.push(
          webServer.register({
            kind: 'exact',
            path,
            async handler(req, res) {
              if (trust) {
                const rejection = trust(req)
                if (rejection !== undefined) {
                  await sendWebResponse(res, Response.json({ error: '未授权' }, { status: 401 }))
                  return
                }
              }
              if (!methods.includes(req.method ?? '')) {
                await sendWebResponse(res, Response.json({ error: '方法不允许' }, { status: 405 }))
                return
              }
              try {
                const request = await toWebRequest(req)
                await sendWebResponse(res, await handler(request))
              } catch (error) {
                await sendWebResponse(res, Response.json({ error: error instanceof Error ? error.message : String(error) }, { status: 500 }))
              }
            },
          }),
        )
      },
    )

    if (openmontageRepo) {
      const openMontageEventsHandler = createOpenMontageEventsHandler({ repo: openmontageRepo })
      disposers.push(
        webServer.register({
          kind: 'exact',
          path: '/api/paipiange.openmontage.project.events',
          async handler(req, res) {
            if (trust) {
              const rejection = trust(req)
              if (rejection !== undefined) {
                await sendWebResponse(res, Response.json({ error: '未授权' }, { status: 401 }))
                return
              }
            }
            if (req.method !== 'GET') {
              await sendWebResponse(res, Response.json({ error: '方法不允许' }, { status: 405 }))
              return
            }
            openMontageEventsHandler(req, res)
          },
        }),
      )
    }
  } catch (error) {
    for (const dispose of disposers.reverse()) {
      try {
        dispose()
      } catch {
        // best-effort rollback
      }
    }
    storage.close()
    throw error
  }

  storybooks.reconcile()
  comics.reconcile()
  gzh.reconcile()
  generationQueue.start()
  diehao.recover()
  storybooks.reconcile()
  comics.reconcile()
  gzh.reconcile()
  gzh.startLocalScheduler()

  ctx.effect(() => () => {
    gzh.stopLocalScheduler()
    generationQueue.stop()
    diehao.dispose()
    detachOpenMontageStageQueue?.()
    for (const dispose of disposers.reverse()) {
      try {
        dispose()
      } catch {
        // best-effort teardown
      }
    }
    storage.close()
  }, 'paipiange.sqlite')
}

async function runAutomaticBackup(storage: PaipiangeDatabase, settings: SettingsRepository): Promise<void> {
  const policy = settings.getBackupPolicy()
  if (!policy.enabled) return
  const lastRun = policy.lastRunAt ? Date.parse(policy.lastRunAt) : 0
  const intervalMs = policy.intervalDays * 24 * 60 * 60 * 1000
  if (lastRun > 0 && Date.now() - lastRun < intervalMs) return

  await storage.createBackup('paipiange-auto')
  settings.setBackupPolicy({ lastRunAt: new Date().toISOString() })

  const automatic = readdirSync(storage.paths.backups)
    .filter((filename) => filename.startsWith('paipiange-auto-') && filename.endsWith('.sqlite'))
    .map((filename) => ({ filename, mtime: statSync(join(storage.paths.backups, filename)).mtimeMs }))
    .sort((a, b) => b.mtime - a.mtime)
  for (const stale of automatic.slice(policy.retention)) {
    rmSync(join(storage.paths.backups, stale.filename), { force: true })
  }
}
