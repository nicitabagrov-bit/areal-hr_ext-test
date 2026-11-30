import { IsString, IsNotEmpty, MaxLength } from 'class-validator';

export class CreateFileCategoryDto {
  @IsString()
  @IsNotEmpty({ message: 'Название категории обязательно' })
  @MaxLength(100, { message: 'Название не длиннее 100 символов' })
  name!: string;
}
