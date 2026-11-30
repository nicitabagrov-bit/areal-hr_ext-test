import {
  Controller,
  Get,
  Post,
  Body,
  Patch,
  Param,
  Delete,
  UseInterceptors,
  UploadedFile,
  ParseUUIDPipe,
  BadRequestException,
  Res,
  NotFoundException
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { FilesService } from './files.service.js';
import { diskStorage } from 'multer';
import { extname, join } from 'path';
import * as fs from 'fs';
import type { Response } from 'express';
import { CreateFileDto } from './dto/create-file.dto.js';
import { UpdateFileDto } from './dto/update-file.dto.js';

@Controller('files')
export class FilesController {
  constructor(private readonly filesService: FilesService) {}

  @Get()
  findAll() {
    return this.filesService.findAll();
  }

  @Get(':id')
  findOne(@Param('id', ParseUUIDPipe) id: string) {
    return this.filesService.findOne(id);
  }

  // НОВЫЙ МЕТОД ДЛЯ СКАЧИВАНИЯ (без Guard'а)
  @Get(':id/download')
  async downloadFile(@Param('id', ParseUUIDPipe) id: string, @Res() res: Response) {
    const file = await this.filesService.findOne(id);
    if (!file) throw new NotFoundException('Файл не найден');

    const filePath = join(process.cwd(), file.file_path);
    if (!fs.existsSync(filePath)) {
      throw new NotFoundException('Файл отсутствует на диске');
    }

    res.download(filePath);
  }

  @Post()
  @UseInterceptors(FileInterceptor('file', {
    storage: diskStorage({
      destination: './uploads',
      filename: (req, file, cb) => {
        const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1e9);
        cb(null, `${uniqueSuffix}${extname(file.originalname)}`);
      }
    }),
    limits: { fileSize: 5 * 1024 * 1024 },
    fileFilter: (req, file, cb) => {
      if (!file.originalname.match(/\.(jpg|jpeg|png|pdf)$/i)) {
        return cb(new BadRequestException('Only image and PDF files are allowed'), false);
      }
      cb(null, true);
    }
  }))
  async create(@UploadedFile() file: Express.Multer.File, @Body() body: CreateFileDto) {
    if (!file) {
      throw new BadRequestException('File is required');
    }

    try {
      return await this.filesService.create({
        employee_id: body.employee_id,
        category_id: body.category_id || null,
        name: body.name || file.originalname,
        file_path: file.path,
        mime_type: file.mimetype,
      });
    } catch (error) {
      if (fs.existsSync(file.path)) {
        fs.unlinkSync(file.path);
      }
      throw error;
    }
  }

  @Patch(':id')
  update(@Param('id', ParseUUIDPipe) id: string, @Body() updateFileDto: UpdateFileDto) {
    return this.filesService.update(id, updateFileDto);
  }

  @Delete(':id')
  remove(@Param('id', ParseUUIDPipe) id: string) {
    return this.filesService.softDelete(id);
  }
}
