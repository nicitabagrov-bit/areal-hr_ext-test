import { Test, TestingModule } from '@nestjs/testing';
import {
  BadRequestException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { EmployeesService } from './employees.service.js';
import { HistoryLogger } from '../change-history/history-logger.service.js';
import { vi } from 'vitest';

describe('EmployeesService', () => {
  let service: EmployeesService;

  const mockPool = {
    query: vi.fn(),
    connect: vi.fn(),
  };
  const mockLogger = {
    log: vi.fn(),
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        EmployeesService,
        { provide: 'PG_POOL', useValue: mockPool },
        { provide: HistoryLogger, useValue: mockLogger },
      ],
    }).compile();

    service = module.get<EmployeesService>(EmployeesService);
    vi.resetAllMocks();
  });

  describe('create', () => {
    const validDto = {
      last_name: 'Иванов',
      first_name: 'Иван',
      birth_date: '1990-05-10',
      phone: '+7 900 000-00-00',
      email: 'ivanov@example.com',
      passport_series: '1234',
      passport_number: '567890',
      passport_issue_date: '2015-06-01',
      passport_department_code: '760-001',
      passport_issued_by: 'ОВД Ярославля',
    };

    it('не пропускает дату рождения в будущем', async () => {
      await expect(
        service.create({ ...validDto, birth_date: '2099-01-01' } as any),
      ).rejects.toThrow(BadRequestException);

      expect(mockPool.connect).not.toHaveBeenCalled();
    });

    it('не пропускает серию паспорта из букв (п. 3)', async () => {
      await expect(
        service.create({ ...validDto, passport_series: 'абвг' } as any),
      ).rejects.toThrow(BadRequestException);

      expect(mockPool.connect).not.toHaveBeenCalled();
    });

    it('создаёт сотрудника в транзакции и пишет в историю', async () => {
      const mockClient = {
        query: vi
          .fn()
          .mockResolvedValueOnce({ rows: [] }) // BEGIN
          .mockResolvedValueOnce({
            rows: [{ id: 'e1', last_name: 'Иванов', first_name: 'Иван' }],
          }) // INSERT
          .mockResolvedValueOnce({ rows: [] }), // COMMIT
        release: vi.fn(),
      };
      mockPool.connect.mockResolvedValueOnce(mockClient);

      const result = await service.create(validDto as any);

      expect(result.last_name).toBe('Иванов');
      expect(mockClient.query.mock.calls[0][0]).toContain('BEGIN');
      expect(mockClient.query.mock.calls[1][0]).toContain('INSERT INTO employees');
      expect(mockClient.query.mock.calls[2][0]).toContain('COMMIT');
      expect(mockLogger.log).toHaveBeenCalledWith(
        expect.objectContaining({ entity_type: 'employee', field_name: 'create' }),
      );
      expect(mockClient.release).toHaveBeenCalled();
    });
  });

  describe('update (п. 4)', () => {
    const employeeId = 'e1';

    it('не даёт обнулить фамилию', async () => {
      await expect(
        service.update(employeeId, { last_name: null } as any),
      ).rejects.toThrow(BadRequestException);

      expect(mockPool.query).not.toHaveBeenCalled();
    });

    it('бросает ForbiddenException, если сотрудник уволен', async () => {
      mockPool.query.mockResolvedValueOnce({
        rows: [{ dismissed_at: new Date() }],
      });

      await expect(
        service.update(employeeId, { first_name: 'Пётр' } as any),
      ).rejects.toThrow(ForbiddenException);
    });

    it('пропускает изменение, если сотрудник не уволен', async () => {
      mockPool.query
        .mockResolvedValueOnce({ rows: [{ dismissed_at: null }] }) // проверка увольнения
        .mockResolvedValueOnce({
          rows: [{ id: employeeId, first_name: 'Иван' }],
          rowCount: 1,
        }) // старые данные
        .mockResolvedValueOnce({
          rows: [{ id: employeeId, first_name: 'Пётр' }],
        }); // UPDATE

      const result = await service.update(employeeId, {
        first_name: 'Пётр',
      } as any);

      expect(result.first_name).toBe('Пётр');
      const updateCall = mockPool.query.mock.calls[2];
      expect(updateCall[0]).toContain('UPDATE employees');
    });

    it('не логирует в историю, если поле не изменилось', async () => {
      mockPool.query
        .mockResolvedValueOnce({ rows: [{ dismissed_at: null }] })
        .mockResolvedValueOnce({
          rows: [{ id: employeeId, first_name: 'Иван' }],
          rowCount: 1,
        })
        .mockResolvedValueOnce({
          rows: [{ id: employeeId, first_name: 'Иван' }],
        });

      await service.update(employeeId, { first_name: 'Иван' } as any);

      expect(mockLogger.log).not.toHaveBeenCalled();
    });

    it('бросает 404, если сотрудник не найден', async () => {
      mockPool.query
        .mockResolvedValueOnce({ rows: [{ dismissed_at: null }] })
        .mockResolvedValueOnce({ rows: [], rowCount: 0 });

      await expect(
        service.update('no-such-id', { first_name: 'X' } as any),
      ).rejects.toThrow(NotFoundException);
    });
  });

  describe('softDelete', () => {
    it('мягко удаляет сотрудника и пишет в историю', async () => {
      mockPool.query.mockResolvedValueOnce({
        rows: [{ id: 'e1', last_name: 'Иванов', first_name: 'Иван' }],
        rowCount: 1,
      });

      const result = await service.softDelete('e1');

      expect(result).toEqual({ message: 'Employee soft deleted' });
      expect(mockPool.query.mock.calls[0][0]).toContain('deleted_at = now()');
      expect(mockLogger.log).toHaveBeenCalledWith(
        expect.objectContaining({ entity_type: 'employee', field_name: 'delete' }),
      );
    });

    it('бросает 404, если сотрудник не найден', async () => {
      mockPool.query.mockResolvedValueOnce({ rows: [], rowCount: 0 });

      await expect(service.softDelete('no-such-id')).rejects.toThrow(
        NotFoundException,
      );
    });
  });
});
