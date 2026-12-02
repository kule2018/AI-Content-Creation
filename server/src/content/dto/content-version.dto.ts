import { IsIn, IsOptional } from 'class-validator';
import { PageQueryDto } from '../../common/pagination';

export class ContentVersionQueryDto extends PageQueryDto {
  /** 按快照类型筛选：create / generate / edit / approved / restore */
  @IsOptional()
  @IsIn(['create', 'generate', 'edit', 'approved', 'restore'])
  type?: string;
}
