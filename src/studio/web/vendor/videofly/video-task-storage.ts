// Adapted from VideoFly MIT: session-only bounded offline rehearsals. See LICENSE.
export interface VideoTask {
  userId?: string;
  videoId: string;
  taskId?: string;
  prompt?: string;
  model?: string;
  mode?: string;
  status: "pending" | "generating" | "completed" | "failed";
  createdAt: number;
  notified?: boolean;
}

export class VideoTaskStorage {
  private readonly STORAGE_KEY = "kejicode_studio_rehearsal_v1";
  private readonly EXPIRY_MS = 24 * 60 * 60 * 1000; // 24 hours

  private getStorageKey(userId?: string) {
    return `${this.STORAGE_KEY}:${userId ?? "anon"}`;
  }

  addTask(task: VideoTask): void {
    const tasks = this.getAllTasks(task.userId);
    if (tasks.length >= 50 && !tasks.some(t=>t.videoId === task.videoId)) throw new Error("本机演示任务已满，请先清理旧回执");
    const exists = tasks.find((t) => t.videoId === task.videoId);
    if (!exists) {
      tasks.push(task);
    }
    this.saveTasks(tasks, task.userId);
  }

  updateTask(
    videoId: string,
    updates: Partial<VideoTask>,
    userId?: string
  ): void {
    const tasks = this.getAllTasks(userId);
    const index = tasks.findIndex((t) => t.videoId === videoId);
    if (index !== -1) {
      tasks[index] = { ...tasks[index], ...updates };
      this.saveTasks(tasks, userId);
    }
  }

  clear(userId?: string): void { sessionStorage.removeItem(this.getStorageKey(userId)); }

  removeTask(videoId: string, userId?: string): void {
    const tasks = this.getAllTasks(userId).filter((t) => t.videoId !== videoId);
    this.saveTasks(tasks, userId);
  }

  getGeneratingTasks(userId?: string): VideoTask[] {
    return this.getAllTasks(userId).filter(
      (t) => t.status === "generating" || t.status === "pending"
    );
  }

  clearExpiredTasks(userId?: string): void {
    const now = Date.now();
    const tasks = this.getAllTasks(userId).filter(
      (t) => now - t.createdAt < this.EXPIRY_MS
    );
    this.saveTasks(tasks, userId);
  }

  getAllTasks(userId?: string): VideoTask[] {
    if (typeof window === "undefined") return [];
    const data = sessionStorage.getItem(this.getStorageKey(userId));
    if (!data) return [];
    try {
      const rows: unknown = JSON.parse(data);
      if (!Array.isArray(rows)) throw new Error("damaged rehearsal cache");
      return rows.filter((v): v is VideoTask => !!v && typeof v === "object" && typeof v.videoId === "string" && /^[a-f0-9-]{36}$/i.test(v.videoId) && typeof v.createdAt === "number" && Number.isFinite(v.createdAt) && ["pending","generating","completed","failed"].includes(v.status) && typeof v.model === "string" && v.model.length <= 180 && typeof v.mode === "string" && v.mode.length <= 160 && typeof v.prompt === "string" && v.prompt.length <= 2000 && Date.now()-v.createdAt < this.EXPIRY_MS && v.createdAt <= Date.now()+60000).slice(-50);
    } catch {
      throw new Error("演示缓存无法读取；请清理演示数据后再试。");
    }
  }

  private saveTasks(tasks: VideoTask[], userId?: string): void {
    if (typeof window === "undefined") return;
    sessionStorage.setItem(this.getStorageKey(userId), JSON.stringify(tasks));
  }
}

export const videoTaskStorage = new VideoTaskStorage();
