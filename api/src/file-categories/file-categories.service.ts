import { Inject, Injectable, NotFoundException, ConflictException } from '@nestjs/common';
import { Pool } from 'pg';

@Injectable()
export class FileCategoriesService {
  constructor(@Inject('PG_POOL') private pool: Pool) {}

  async findAll() {
    const res = await this.pool.query('SELECT * FROM file_categories WHERE deleted_at IS NULL');
    return res.rows;
  }

  async findOne(id: string) {
    const res = await this.pool.query('SELECT * FROM file_categories WHERE id = $1 AND deleted_at IS NULL', [id]);
    if (res.rows.length === 0) throw new NotFoundException('Category not found');
    return res.rows[0];
  }

  async create(data: { name: string }) {
    const dup = await this.pool.query(
      'SELECT id FROM file_categories WHERE name = $1 AND deleted_at IS NULL',
      [data.name],
    );
    if (dup.rows.length > 0) {
      throw new ConflictException(`Категория "${data.name}" уже существует`);
    }

    const res = await this.pool.query(
      'INSERT INTO file_categories (name) VALUES ($1) RETURNING *',
      [data.name],
    );
    return res.rows[0];
  }

  async update(id: string, data: { name?: string }) {
    const existing = await this.pool.query(
      'SELECT id FROM file_categories WHERE id = $1 AND deleted_at IS NULL',
      [id],
    );
    if (existing.rows.length === 0) throw new NotFoundException('Category not found');

    if (data.name !== undefined) {
      const dup = await this.pool.query(
        'SELECT id FROM file_categories WHERE name = $1 AND deleted_at IS NULL AND id <> $2',
        [data.name, id],
      );
      if (dup.rows.length > 0) {
        throw new ConflictException(`Категория "${data.name}" уже существует`);
      }

      const res = await this.pool.query(
        'UPDATE file_categories SET name = $1, updated_at = now() WHERE id = $2 AND deleted_at IS NULL RETURNING *',
        [data.name, id],
      );
      return res.rows[0];
    }

    return this.findOne(id);
  }

  async softDelete(id: string) {
    const res = await this.pool.query(
      'UPDATE file_categories SET deleted_at = now() WHERE id = $1 AND deleted_at IS NULL RETURNING *',
      [id],
    );
    if (res.rows.length === 0) throw new NotFoundException('Category not found');
    return { message: 'Category soft deleted' };
  }
}
