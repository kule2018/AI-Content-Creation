import { Type } from 'class-transformer';
import { IsArray, IsIn, IsInt, IsOptional, IsString, MaxLength, ValidateNested } from 'class-validator';
import { PageQueryDto } from '../../common/pagination';

export class CreateVariantDto {
  @IsString()
  @MaxLength(64)
  key: string;

  @IsString()
  @MaxLength(128)
  name: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  trafficRatio?: number;

  @IsOptional()
  payload?: any;
}

export class CreateExperimentDto {
  @IsString()
  @MaxLength(64)
  key: string;

  @IsString()
  @MaxLength(128)
  name: string;

  @IsOptional()
  @IsIn(['draft', 'running', 'paused', 'stopped'])
  status?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  teamId?: number;

  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => CreateVariantDto)
  variants: CreateVariantDto[];
}

export class UpdateExperimentDto {
  @IsOptional()
  @IsString()
  @MaxLength(128)
  name?: string;

  @IsOptional()
  @IsIn(['draft', 'running', 'paused', 'stopped'])
  status?: string;
}

export class ExperimentQueryDto extends PageQueryDto {
  @IsOptional()
  @IsString()
  @MaxLength(64)
  key?: string;

  @IsOptional()
  @IsIn(['draft', 'running', 'paused', 'stopped'])
  status?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  teamId?: number;
}
