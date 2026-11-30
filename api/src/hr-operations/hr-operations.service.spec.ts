import { Test, TestingModule } from '@nestjs/testing';
import { BadRequestException, NotFoundException } from '@nestjs/common';
import { HrOperationsService } from './hr-operations.service.js';
import { HistoryLogger } from '../change-history/history-logger.service.js';
import { vi } from 'vitest';

describe('HrOperationsService', () => {
  let service: HrOperationsService;

  const mockPool = { query: vi.fn() };
  const mockLogger = { log: vi.fn() };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        HrOperationsService,
        { provide: 'PG_POOL', useValue: mockPool },
        { provide: HistoryLogger, useValue: mockLogger },
      ],
    }).compile();

    service = module.get<HrOperationsService>(HrOperationsService);
    vi.resetAllMocks();
  });

  describe('create', () => {
    it('нанимает сотрудника: обновляет отдел и пишет лог', async () => {
      const created = { id: 'op1', operation_type: 'hire' };
      mockPool.query
        .mockResolvedValueOnce({
          rows: [{ id: 'e1', dismissed_at: null, department_id: null }],
          rowCount: 1,
        }) 
        .mockResolvedValueOnce({ rows: [], rowCount: 1 }) 
        .mockResolvedValueOnce({ rows: [created], rowCount: 1 }); 

      const result = await service.create({
        employee_id: 'e1',
        operation_type: 'hire',
        department_id: 'd1',
        position_id: 'pos1',
        salary: 100000,
      } as any);

      expect(result).toEqual(created);

      const updateCall = mockPool.query.mock.calls[1];
      expect(updateCall[0]).toContain('UPDATE employees');
      expect(updateCall[0]).toContain('dismissed_at = NULL');
      expect(mockLogger.log).toHaveBeenCalledTimes(1);
      expect(mockLogger.log).toHaveBeenCalledWith(
        expect.objectContaining({
          entity_type: 'hr_operation',
          field_name: 'create',
        }),
      );
    });

    it('не нанимает уже уволенного сотрудника', async () => {
      mockPool.query.mockResolvedValueOnce({
        rows: [{ id: 'e1', dismissed_at: new Date(), department_id: 'd1' }],
        rowCount: 1,
      });

      await expect(
        service.create({
          employee_id: 'e1',
          operation_type: 'hire',
          department_id: 'd1',
          position_id: 'pos1',
          salary: 100000,
        } as any),
      ).rejects.toThrow(BadRequestException);

      // до UPDATE и INSERT дело не дошло
      expect(mockPool.query).toHaveBeenCalledTimes(1);
    });

    it('при найме без зарплаты бросает ошибку до INSERT', async () => {
      mockPool.query.mockResolvedValueOnce({
        rows: [{ id: 'e1', dismissed_at: null, department_id: null }],
        rowCount: 1,
      });

      await expect(
        service.create({
          employee_id: 'e1',
          operation_type: 'hire',
          department_id: 'd1',
          position_id: 'pos1',
        } as any),
      ).rejects.toThrow(BadRequestException);

      const inserts = mockPool.query.mock.calls.filter((call) =>
        call[0].includes('INSERT INTO hr_operations'),
      );
      expect(inserts).toHaveLength(0);
    });

    it('увольняет принятого сотрудника и пишет два лога', async () => {
      const created = { id: 'op2', operation_type: 'dismissal' };
      mockPool.query
        .mockResolvedValueOnce({
          rows: [{ id: 'e1', dismissed_at: null, department_id: 'd1' }],
          rowCount: 1,
        })
        .mockResolvedValueOnce({ rows: [], rowCount: 1 }) 
        .mockResolvedValueOnce({ rows: [created], rowCount: 1 }); 

      const result = await service.create({
        employee_id: 'e1',
        operation_type: 'dismissal',
      } as any);

      expect(result).toEqual(created);
      expect(mockPool.query.mock.calls[1][0]).toContain('dismissed_at = now()');
      expect(mockLogger.log).toHaveBeenCalledTimes(2); // операция + увольнение
      expect(mockLogger.log).toHaveBeenLastCalledWith(
        expect.objectContaining({
          entity_type: 'employee',
          field_name: 'dismissal',
        }),
      );
    });

    it('не уволит непринятого сотрудника', async () => {
      mockPool.query.mockResolvedValueOnce({
        rows: [{ id: 'e1', dismissed_at: null, department_id: null }],
        rowCount: 1,
      });

      await expect(
        service.create({ employee_id: 'e1', operation_type: 'dismissal' } as any),
      ).rejects.toThrow(BadRequestException);

      expect(mockPool.query).toHaveBeenCalledTimes(1);
    });

    it('бросает ошибку, если сотрудник не найден', async () => {
      mockPool.query.mockResolvedValueOnce({ rows: [], rowCount: 0 });

      await expect(
        service.create({
          employee_id: 'no-such-id',
          operation_type: 'hire',
          department_id: 'd1',
          position_id: 'pos1',
          salary: 1,
        } as any),
      ).rejects.toThrow(BadRequestException);
    });
  });

  describe('findOne', () => {
    it('бросает 404, если операция не найдена', async () => {
      mockPool.query.mockResolvedValueOnce({ rows: [], rowCount: 0 });

      await expect(service.findOne('no-such-id')).rejects.toThrow(
        NotFoundException,
      );
    });
  });

  describe('update', () => {
    it('меняет тип на dismissal и ставит dismissed_at сотруднику', async () => {
      const updated = { id: 'op1', operation_type: 'dismissal', employee_id: 'e1' };
      mockPool.query
        .mockResolvedValueOnce({
          rows: [{ id: 'op1', operation_type: 'hire', employee_id: 'e1' }],
          rowCount: 1,
        }) 
        .mockResolvedValueOnce({ rows: [], rowCount: 1 }) 
        .mockResolvedValueOnce({ rows: [updated], rowCount: 1 }); 

      const result = await service.update('op1', { operation_type: 'dismissal' } as any);

      expect(result.operation_type).toBe('dismissal');
      expect(mockPool.query.mock.calls[1][0]).toContain('dismissed_at = now()');
    });

    it('при пустых полях возвращает данные через findOne', async () => {
      const operation = { id: 'op1', operation_type: 'hire', employee_id: 'e1' };
      mockPool.query
        .mockResolvedValueOnce({ rows: [operation], rowCount: 1 }) 
        .mockResolvedValueOnce({ rows: [operation], rowCount: 1 }); 

      const result = await service.update('op1', {} as any);

      expect(result).toEqual(operation);
    });

    it('бросает 404, если операция не найдена', async () => {
      mockPool.query.mockResolvedValueOnce({ rows: [], rowCount: 0 });

      await expect(
        service.update('no-such-id', { salary: 5 } as any),
      ).rejects.toThrow(NotFoundException);
    });
  });

  describe('softDelete', () => {
    it('удаляет dismissal-операцию и возвращает сотрудника на работу', async () => {
      mockPool.query
        .mockResolvedValueOnce({
          rows: [{ id: 'op2', operation_type: 'dismissal', employee_id: 'e1' }],
          rowCount: 1,
        })
        .mockResolvedValueOnce({ rows: [], rowCount: 1 }) 
        .mockResolvedValueOnce({ rows: [], rowCount: 1 }); 

      const result = await service.softDelete('op2');

      expect(result).toEqual({ message: 'Operation soft deleted' });
      expect(mockPool.query.mock.calls[1][0]).toContain('dismissed_at = NULL');
      expect(mockPool.query.mock.calls[2][0]).toContain('deleted_at = now()');
    });

    it('не трогает сотрудника при удалении обычной операции', async () => {
      mockPool.query
        .mockResolvedValueOnce({
          rows: [{ id: 'op1', operation_type: 'hire', employee_id: 'e1' }],
          rowCount: 1,
        })
        .mockResolvedValueOnce({ rows: [], rowCount: 1 });

      const result = await service.softDelete('op1');

      expect(result).toEqual({ message: 'Operation soft deleted' });
      // вызова UPDATE employees не было
      const employeeUpdates = mockPool.query.mock.calls.filter((call) =>
        call[0].includes('UPDATE employees'),
      );
      expect(employeeUpdates).toHaveLength(0);
    });

    it('бросает 404, если операция не найдена', async () => {
      mockPool.query.mockResolvedValueOnce({ rows: [], rowCount: 0 });

      await expect(service.softDelete('no-such-id')).rejects.toThrow(
        NotFoundException,
      );
    });
  });
});
