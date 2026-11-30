import { Test, TestingModule } from '@nestjs/testing';
import { NotFoundException } from '@nestjs/common';
import { PassportsService } from './passports.service.js';
import { vi } from 'vitest';

describe('PassportsService', () => {
  let service: PassportsService;

  const mockPool = {
    query: vi.fn(),
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        PassportsService,
        { provide: 'PG_POOL', useValue: mockPool },
      ],
    }).compile();

    service = module.get<PassportsService>(PassportsService);
    vi.resetAllMocks();
  });

  describe('findOne', () => {
    it('возвращает паспорт по id', async () => {
      const passport = { id: 'p1', series: '1234', number: '567890' };
      mockPool.query.mockResolvedValueOnce({ rows: [passport], rowCount: 1 });

      const result = await service.findOne('p1');

      expect(result).toEqual(passport);
      expect(mockPool.query.mock.calls[0][1]).toEqual(['p1']);
    });

    it('бросает 404, если паспорт не найден или удалён', async () => {
      mockPool.query.mockResolvedValueOnce({ rows: [], rowCount: 0 });

      await expect(service.findOne('no-such-id')).rejects.toThrow(
        NotFoundException,
      );
    });
  });

  describe('create', () => {
    const dto = {
      employee_id: 'e1',
      series: '1234',
      number: '567890',
      issue_date: '2020-01-15',
      department_code: '760-001',
      issued_by: 'ОВД Ярославля',
    };

    it('бросает 404, если сотрудник не существует', async () => {
      mockPool.query.mockResolvedValueOnce({ rows: [], rowCount: 0 });

      await expect(service.create(dto as any)).rejects.toThrow(
        NotFoundException,
      );

      // INSERT не должен был выполниться
      expect(mockPool.query).toHaveBeenCalledTimes(1);
    });

    it('создаёт паспорт и передаёт все поля в INSERT', async () => {
      const created = { id: 'p1', ...dto };
      mockPool.query
        .mockResolvedValueOnce({ rows: [{ id: 'e1' }], rowCount: 1 }) // проверка сотрудника
        .mockResolvedValueOnce({ rows: [created], rowCount: 1 }); // INSERT

      const result = await service.create(dto as any);

      expect(result).toEqual(created);

      const insertCall = mockPool.query.mock.calls[1];
      expect(insertCall[0]).toContain('INSERT INTO passports');
      expect(insertCall[1]).toEqual([
        'e1',
        '1234',
        '567890',
        '2020-01-15',
        '760-001',
        'ОВД Ярославля',
      ]);
    });
  });

  describe('update', () => {
    it('обновляет только переданные поля', async () => {
      const updated = { id: 'p1', series: '4321' };
      mockPool.query.mockResolvedValueOnce({ rows: [updated], rowCount: 1 });

      const result = await service.update('p1', { series: '4321' } as any);

      expect(result).toEqual(updated);

      const [sql, values] = mockPool.query.mock.calls[0];
      expect(sql).toContain('series = $1');
      expect(sql).toContain('updated_at = now()');
      expect(sql).not.toContain('number ='); // номер не передавали — в UPDATE его нет
      expect(values).toEqual(['4321', 'p1']); // id идёт последним параметром
    });

    it('возвращает findOne, если не передано ни одного поля', async () => {
      const passport = { id: 'p1', series: '1234' };
      mockPool.query.mockResolvedValueOnce({ rows: [passport], rowCount: 1 });

      const result = await service.update('p1', {} as any);

      expect(result).toEqual(passport);
      expect(mockPool.query.mock.calls[0][0]).toContain('SELECT * FROM passports');
    });

    it('бросает 404, если паспорт не найден', async () => {
      mockPool.query.mockResolvedValueOnce({ rows: [], rowCount: 0 });

      await expect(
        service.update('no-such-id', { series: '4321' } as any),
      ).rejects.toThrow(NotFoundException);
    });
  });

  describe('softDelete', () => {
    it('мягко удаляет паспорт (deleted_at = now())', async () => {
      mockPool.query.mockResolvedValueOnce({
        rows: [{ id: 'p1', deleted_at: new Date() }],
        rowCount: 1,
      });

      const result = await service.softDelete('p1');

      expect(result).toEqual({ message: 'Passport soft deleted' });
      expect(mockPool.query.mock.calls[0][0]).toContain('deleted_at = now()');
      expect(mockPool.query.mock.calls[0][0]).toContain('deleted_at IS NULL');
    });

    it('бросает 404, если паспорт не найден', async () => {
      mockPool.query.mockResolvedValueOnce({ rows: [], rowCount: 0 });

      await expect(service.softDelete('no-such-id')).rejects.toThrow(
        NotFoundException,
      );
    });
  });

  describe('findByEmployee', () => {
    it('возвращает паспорта сотрудника', async () => {
      const rows = [{ id: 'p1', employee_id: 'e1' }];
      mockPool.query.mockResolvedValueOnce({ rows });

      const result = await service.findByEmployee('e1');

      expect(result).toEqual(rows);
      expect(mockPool.query.mock.calls[0][1]).toEqual(['e1']);
    });
  });
});
