import { Transform, Type } from 'class-transformer';
import { IsNumber, IsString, Matches, Max, Min } from 'class-validator';

export class SearchCepsDto {
  @IsString()
  @Transform(({ value }) => String(value ?? '').trim())
  @Matches(/^\d{5}-?\d{3}$/, { message: 'cep must follow 00000-000 or 00000000' })
  cep!: string;

  @Type(() => Number)
  @IsNumber({}, { message: 'raioKm must be a number' })
  @Min(0.1, { message: 'raioKm must be >= 0.1' })
  @Max(2000, { message: 'raioKm must be <= 2000' })
  raioKm!: number;
}
