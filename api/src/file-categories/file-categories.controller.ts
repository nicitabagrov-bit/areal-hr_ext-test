import { Controller, Get, Post, Body, Patch, Param, Delete, ParseUUIDPipe } from '@nestjs/common';
import { FileCategoriesService } from './file-categories.service.js';
import { CreateFileCategoryDto } from './dto/create-file-category.dto.js';
import { UpdateFileCategoryDto } from './dto/update-file-category.dto.js';

@Controller('file-categories')
export class FileCategoriesController {
  constructor(private readonly fileCategoriesService: FileCategoriesService) {}

  @Get()
  findAll() {
    return this.fileCategoriesService.findAll();
  }

  @Get(':id')
  findOne(@Param('id', ParseUUIDPipe) id: string) {
    return this.fileCategoriesService.findOne(id);
  }

  @Post()
  create(@Body() createFileCategoryDto: CreateFileCategoryDto) {
    return this.fileCategoriesService.create(createFileCategoryDto);
  }

  @Patch(':id')
  update(@Param('id', ParseUUIDPipe) id: string, @Body() updateFileCategoryDto: UpdateFileCategoryDto) {
    return this.fileCategoriesService.update(id, updateFileCategoryDto);
  }

  @Delete(':id')
  remove(@Param('id', ParseUUIDPipe) id: string) {
    return this.fileCategoriesService.softDelete(id);
  }
}
