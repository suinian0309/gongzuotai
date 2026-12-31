import type { CreationRepository, CreationType } from '../../storage/creationRepository'
import type { SettingsRepository } from '../../storage/SettingsRepository'
import type { AssetRepository } from '../../storage/assetRepository'
import type { TemplateRepository } from '../../storage/templateRepository'
import type { InspirationRepository } from '../../storage/inspirationRepository'
import type { SavedInspirationRepository } from '../../storage/SavedInspirationRepository'
import type { PublishRepository } from '../../storage/publishRepository'
import type { TaskRepository } from '../../storage/taskRepository'
import type { GraphicSessionRepository } from '../../storage/graphicSessionRepository'
import type { AnalyticsRepository } from '../../storage/AnalyticsRepository'
import type { ExportService } from '../../storage/exportService'
import type { ImageGenService } from '../../imagegen/ImageGenService'
import type { LlmService } from '../../textgen/types'
import type { WechatPublishService } from '../../publish/WechatPublishService'
import type { GenerationQueue } from '../../queue/GenerationQueue'
import type { StorybookService } from '../../storybook/StorybookService'
import type { ComicGenService } from '../../comicgen/ComicGenService'
import type { ComicRepository } from '../../storage/comicRepository'
import type { GzhPipelineService } from '../../gzh/GzhPipelineService'
import type { HotSpotService } from '../../hotspot/HotSpotService'
import type { EngineManager } from '../../openmontage/EngineManager'
import type { OpenMontageInstaller } from '../../openmontage/OpenMontageInstaller'
import type { OpenMontageLifecycleService } from '../../openmontage/OpenMontageLifecycleService'
import type { OpenMontageBackupService } from '../../openmontage/OpenMontageBackupService'
import type { OpenMontageLlmAdapter } from '../../openmontage/OpenMontageLlmAdapter'
import type { OpenMontageDiagnosticsService, OpenMontageResourceGuard } from '../../openmontage/OpenMontageObservability'
import type { OpenMontageStageQueue } from '../../openmontage/OpenMontageStageQueue'
import type { PipelineService } from '../../openmontage/PipelineService'
import type { ProjectWorkspaceService } from '../../openmontage/ProjectWorkspace'
import type { ResearchBriefService } from '../../openmontage/ResearchBrief'
import type { ProposalService } from '../../openmontage/Proposal'
import type { ScriptService } from '../../openmontage/Script'
import type { ScenePlanService } from '../../openmontage/ScenePlan'
import type { AssetService } from '../../openmontage/Asset'
import type { EditService } from '../../openmontage/Edit'
import type { ComposeService } from '../../openmontage/Compose'
import type { DeliveryService } from '../../openmontage/Delivery'
import type { ComicMotionRenderer } from '../../openmontage/ComicMotionRenderer'
import type { StorybookMotionRenderer } from '../../openmontage/StorybookMotionRenderer'
import type { GithubPromoRenderer } from '../../openmontage/GithubPromoRenderer'
import type { ScreenDemoRenderer } from '../../openmontage/ScreenDemoRenderer'
import type { AnimationRenderer } from '../../openmontage/AnimationRenderer'
import type { MediaPipelineRenderer } from '../../openmontage/MediaPipelineRenderer'
import type { ClipPipelineRenderer } from '../../openmontage/ClipPipelineRenderer'
import type { SpokespersonRenderer } from '../../openmontage/SpokespersonRenderer'
import type { LocalizationDubRenderer } from '../../openmontage/LocalizationDubRenderer'
import type { ReferenceAnalysisService } from '../../openmontage/ReferenceAnalysisService'
import type { VideoProjectRepository } from '../../storage/videoProjectRepository'
import type { CatalogService } from '../../catalogs/CatalogService'

/**
 * Shared types and helpers for the Host HTTP API route modules. Kept separate
 * from `routes.ts` so each domain module can import exactly what it needs.
 */

export type ApiDeps = {
  studioWorkspace?: import('../../storage/StudioWorkspaceRepository').StudioWorkspaceRepository
  creations: CreationRepository
  settings: SettingsRepository
  diehao?: import('../../muse/DiehaoBatch').DiehaoBatch
  assets: AssetRepository
  templates: TemplateRepository
  inspirations: InspirationRepository
  savedInspirations: SavedInspirationRepository
  publish: PublishRepository
  exports: ExportService
  tasks: TaskRepository
  queue: GenerationQueue
  graphicSessions: GraphicSessionRepository
  storybooks: StorybookService
  comics: ComicGenService
  comicRepo: ComicRepository
  gzh: GzhPipelineService
  hotspot: HotSpotService
  analytics: AnalyticsRepository
  wechat: WechatPublishService
  /** Builds a fresh image-gen service so a newly saved backend takes effect without a restart. */
  buildImageGen: () => ImageGenService
  /** Harness `llm` service (for AI inspiration suggestion). Optional. */
  llm?: LlmService
  /** Static catalog service (prompts / Muse prompts / tool welfare) served on demand. */
  catalogs?: CatalogService
  /** OpenMontage engine diagnostics; omitted when the openmontage feature flag is off. */
  openmontageEngine?: EngineManager
  /** Explicit opt-in OpenMontage installer; omitted when the feature flag is off. */
  openmontageInstaller?: OpenMontageInstaller
  /** OpenMontage engine upgrade/rollback/uninstall lifecycle service. */
  openmontageLifecycle?: OpenMontageLifecycleService
  /** OpenMontage project backup and restore service. */
  openmontageBackups?: OpenMontageBackupService
  /** Shared OpenMontage project repository; omitted when the feature flag is off. */
  openmontageRepo?: VideoProjectRepository
  /** Shared OpenMontage durable stage queue; omitted when the feature flag is off. */
  openmontageStageQueue?: OpenMontageStageQueue
  /** OpenMontage pipeline manifest and capability preflight service. */
  openmontagePipeline?: PipelineService
  /** OpenMontage real project workspace sync service. */
  openmontageWorkspace?: ProjectWorkspaceService
  /** OpenMontage grounded research brief service. */
  openmontageResearch?: ResearchBriefService
  /** OpenMontage proposal generation and approval service. */
  openmontageProposal?: ProposalService
  /** OpenMontage grounded script generation, TTS timing and approval service. */
  openmontageScript?: ScriptService
  /** OpenMontage grounded scene plan generation, visual validation and approval service. */
  openmontageScenePlan?: ScenePlanService
  /** OpenMontage local asset generation, manifest and approval service. */
  openmontageAssets?: AssetService
  /** OpenMontage timeline edit, subtitle and audio mix service. */
  openmontageEdit?: EditService
  /** OpenMontage render, QC and final review service. */
  openmontageCompose?: ComposeService
  /** OpenMontage final delivery preview, export and asset-library import service. */
  openmontageDelivery?: DeliveryService
  /** OpenMontage comic-to-motion renderer (local static motion or approved Muse image-to-video). */
  openmontageComicMotion?: ComicMotionRenderer
  /** OpenMontage storybook-to-animated-story renderer (private page images local-first, opt-in remote). */
  openmontageStorybookMotion?: StorybookMotionRenderer
  /** OpenMontage GitHub promo renderer (real screenshots/recordings only, local FFmpeg). */
  openmontageGithubPromo?: GithubPromoRenderer
  openmontageScreenDemo?: ScreenDemoRenderer
  openmontageAnimation?: AnimationRenderer
  openmontageMediaPipeline?: MediaPipelineRenderer
  openmontageClipPipeline?: ClipPipelineRenderer
  /** OpenMontage spokesperson pipeline renderer (authorized real footage editing, local FFmpeg). */
  openmontageSpokesperson?: SpokespersonRenderer
  /** OpenMontage localization-dub pipeline renderer (local translation, TTS, FFmpeg). */
  openmontageLocalizationDub?: LocalizationDubRenderer
  /** OpenMontage reference video analysis service (authorized local/remote source, local FFmpeg). */
  openmontageReferenceAnalysis?: ReferenceAnalysisService
  /** OpenMontage text-step LLM adapter (text-only capability probe and decision log). */
  openmontageLlm?: OpenMontageLlmAdapter
  /** Local resource guard used by heavy OpenMontage routes and stage runs. */
  openmontageResourceGuard?: OpenMontageResourceGuard
  /** Local-only OpenMontage diagnostics service (performance, cache, storage, tokens, costs). */
  openmontageDiagnostics?: OpenMontageDiagnosticsService
}

type FetchHandler = (request: Request) => Promise<Response> | Response

/** The bridge shape the host supplies to adapt Fetch handlers onto its web server. */
export type RegisterRoute = (path: string, methods: string[], handler: FetchHandler) => void

/** Client-side studio id -> Host-side creation type. */
const STUDIO_TO_TYPE: Record<string, CreationType> = {
  article: 'article',
  headline: 'title',
  image: 'image',
  marketing: 'marketing',
  xiaohongshu: 'xiaohongshu',
}

/** Host-side creation type -> client-side studio id. */
const TYPE_TO_STUDIO: Record<CreationType, string> = {
  article: 'article',
  title: 'headline',
  image: 'image',
  marketing: 'marketing',
  xiaohongshu: 'xiaohongshu',
}

export function studioToType(studio: string): CreationType {
  const type = STUDIO_TO_TYPE[studio]
  if (!type) throw new Error(`Unsupported studio: ${studio}`)
  return type
}

export function json(data: unknown, status = 200): Response {
  return Response.json(data, { status, headers: { 'Cache-Control': 'no-store' } })
}

export function error(message: string, status = 400): Response {
  return json({ error: message }, status)
}

/** Normalize a client tag array: trim, drop empties, de-duplicate. */
export function normalizeTags(tags: unknown): string[] | undefined {
  if (!Array.isArray(tags)) return undefined
  const seen = new Set<string>()
  const out: string[] = []
  for (const item of tags) {
    if (typeof item !== 'string') continue
    const tag = item.trim()
    if (!tag || seen.has(tag)) continue
    seen.add(tag)
    out.push(tag)
  }
  return out
}

/** Maps a Host CreationRecord onto the client's flat CreationRecord shape. */
export function toClientCreation(record: ReturnType<CreationRepository['create']>) {
  return {
    id: record.id,
    studio: TYPE_TO_STUDIO[record.type],
    title: record.title,
    topic: record.summary,
    content: record.bodyMd,
    style: String(record.params.style ?? 'cinematic'),
    requirement: String(record.params.requirement ?? ''),
    status: record.status,
    coverAssetId: record.coverAssetId,
    tags: record.tags,
    createdAt: record.createdAt,
    updatedAt: record.updatedAt,
  }
}

export type ClientDraft = {
  studio?: string
  title?: string
  topic?: string
  content?: string
  style?: string
  requirement?: string
  status?: 'draft' | 'queued' | 'archived'
  tags?: string[]
}
