/** 队列任务数据：只放 ID 与必要上下文，避免把大对象塞进 Redis */
export interface PublishJobData {
  taskId: number;
  /** 第几次尝试（用于日志与退避） */
  attempt: number;
}

/** 队列统计，供「平台限流 / 发布健康度」页展示 */
export interface QueueStats {
  driver: 'redis' | 'memory';
  waiting: number;
  active: number;
  delayed: number;
  failed: number;
  completed: number;
}

/**
 * 任务队列抽象。
 * 目前两种实现：
 *  - BullTaskQueue ：BullMQ + Redis，生产环境用，支持延迟、重试、优先级与持久化；
 *  - MemoryTaskQueue：进程内定时队列，无 Redis 也能跑通完整链路（开发 / 演示）。
 * 两者接口一致，业务层不感知差异。
 */
export interface TaskQueue {
  readonly driver: 'redis' | 'memory';
  /** 入队；delayMs 为延迟毫秒；jobId 用于取消 / 去重 */
  enqueue(name: string, data: PublishJobData, opts: { delayMs?: number; jobId?: string }): Promise<string>;
  /** 移除（取消尚未执行的任务） */
  remove(jobId: string): Promise<void>;
  /** 队列状态 */
  stats(): Promise<QueueStats>;
  /** 关闭连接（优雅退出） */
  close(): Promise<void>;
}

/** DI 令牌 */
export const TASK_QUEUE = 'TASK_QUEUE';
/** 队列名 */
export const QUEUE_PUBLISH = 'publish';
export const QUEUE_GENERATION = 'generation';
