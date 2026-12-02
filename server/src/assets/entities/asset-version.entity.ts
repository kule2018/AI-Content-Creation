import { Column, CreateDateColumn, Entity, Index, PrimaryGeneratedColumn } from 'typeorm';

/**
 * 素材版本：同一素材保留生成 / 替换历史。
 * 每次上传新版本都留一条快照，支持回滚到历史版本与对比不同后处理结果。
 */
@Entity('asset_versions')
export class AssetVersion {
  @PrimaryGeneratedColumn()
  id: number;

  @Index()
  @Column()
  assetId: number;

  @Column({ type: 'int' })
  version: number;

  @Column({ length: 255 })
  storageKey: string;

  @Column({ type: 'bigint', default: 0 })
  sizeBytes: number;

  @Column({ length: 255, nullable: true })
  changeNote: string;

  @Column({ length: 64, nullable: true })
  createdBy: string;

  @CreateDateColumn()
  createdAt: Date;
}
