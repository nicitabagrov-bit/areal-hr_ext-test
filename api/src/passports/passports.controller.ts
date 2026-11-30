import {
  Controller,
  Get,
  Post,
  Body,
  Patch,
  Param,
  Delete,
  ParseUUIDPipe,
  BadRequestException
} from '@nestjs/common';
import { PassportsService } from './passports.service.js';
import { CreatePassportDto } from './dto/create-passport.dto.js';
import { UpdatePassportDto } from './dto/update-passport.dto.js';

@Controller('passports')
export class PassportsController {
  constructor(private readonly passportsService: PassportsService) {}

  @Get('employee/:employeeId')
  findByEmployee(@Param('employeeId', ParseUUIDPipe) employeeId: string) {
    return this.passportsService.findByEmployee(employeeId);
  }

  @Get()
  findAll() {
    return this.passportsService.findAll();
  }

  @Get(':id')
  findOne(@Param('id', ParseUUIDPipe) id: string) {
    return this.passportsService.findOne(id);
  }

  @Post()
  create(@Body() createPassportDto: CreatePassportDto) {
    return this.passportsService.create(createPassportDto);
  }

  @Patch(':id')
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() updatePassportDto: UpdatePassportDto
  ) {
    return this.passportsService.update(id, updatePassportDto);
  }

  @Delete(':id')
  remove(@Param('id', ParseUUIDPipe) id: string) {
    return this.passportsService.softDelete(id);
  }
}
