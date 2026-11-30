import { IsString, IsNotEmpty } from 'class-validator';

export class CreateFileCategoryDto {
  @IsString()
  @IsNotEmpty({ message: 'Название категории обязательно' })
  name!: string;
}
