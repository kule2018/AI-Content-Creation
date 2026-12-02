import { Column, CreateDateColumn, Entity, Index, PrimaryGeneratedColumn } from 'typeorm';

/**
 * 图片生成历史。
 * 记录每次文生图 / 图生图的入参与产出，供创作页「生成历史」复用、回溯与清理；
 * 图片本体的长期存放仍走素材中心（本表只存结果地址 / base64 引用）。
 */
@Entity('image_generations')
export class ImageGeneration {
  @PrimaryGeneratedColumn()
  id: number;

  @Index()
  @Column({ nullable: true })
  teamId: number;

  /** text2img / img2img */
  @Index()
  @Column({ length: 16, default: 'text2img' })
  mode: string;

  @Column({ length: 128, nullable: true })
  model: string;

  @Column({ type: 'text' })
  prompt: string;

  @Column({ type: 'text', nullable: true })
  negativePrompt: string;

  @Column({ length: 32, nullable: true })
  size: string;

  @Column({ length: 32, nullable: true })
  style: string;

  @Column({ type: 'int', nullable: true })
  seed: number;

  @Column({ type: 'int', default: 1 })
  n: number;

  /** 结果数组 JSON：[{ url, b64Json, revisedPrompt }] */
  @Column({ type: 'text', nullable: true })
  images: string;

  @Column({ length: 64, nullable: true })
  createdBy: string;

  @Column({ nullable: true })
  createdByUser: number;

  @CreateDateColumn()
  createdAt: Date;
}
