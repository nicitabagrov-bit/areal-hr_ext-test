import { Test, TestingModule } from '@nestjs/testing';
import { BadRequestException, NotFoundException } from '@nestjs/common';
import { HrOperationsService } from './hr-operations.service.js';
import { HistoryLogger } from '../change-history/history-logger.service.js';
import { vi, describe, it, expect, beforeEach } from 'vitest';

describe('HrOperationsService', () => {
  let service: HrOperationsService;

  const mockClient = { query: vi.fn(), release: vi.fn() };
  const mockPool = { query: vi.fn(), connect: vi.fn() };
  const mockLogger = { logWithClient: vi.fn() };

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
    mockPool.connect.mockResolvedValue(mockClient);
    mockLogger.logWithClient.mockResolvedValue(undefined);
  });

  describe('create', () => {
    it('нанимает сотрудника: обновляет отдел и пишет лог', async () => {
      const created = { id: 'op1', operation_type: 'hire' };
      mockClient.query
        .mockResolvedValueOnce(undefined) // BEGIN
        .mockResolvedValueOnce({
          rows: [{ id: 'e1', dismissed_at: null, department_id: null }],
          rowCount: 1,
        }) 
        .mockResolvedValueOnce({ rows: [], rowCount: 1 }) 
        .mockResolvedValueOnce({ rows: [created], rowCount: 1 }) 
        .mockResolvedValueOnce(undefined); 

      const result = await service.create({
        employee_id: 'e1',
        operation_type: 'hire',
        department_id: 'd1',
        position_id: 'pos1',
        salary: 100000,
      } as any);

      expect(result).toEqual(created);

      const updateCall = mockClient.query.mock.calls[2];
      expect(updateCall[0]).toContain('UPDATE employees');
      expect(updateCall[0]).toContain('dismissed_at = NULL');
      expect(mockLogger.logWithClient).toHaveBeenCalledTimes(1);
      expect(mockLogger.logWithClient).toHaveBeenCalledWith(
        mockClient,
        expect.objectContaining({
          entity_type: 'hr_operation',
          field_name: 'create',
        }),
      );
      expect(mockClient.release).toHaveBeenCalledTimes(1);
    });

    it('не нанимает уже уволенного сотрудника', async () => {
      mockClient.query
        .mockResolvedValueOnce(undefined) // BEGIN
        .mockResolvedValueOnce({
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

      expect(mockClient.query).toHaveBeenCalledTimes(3);
      expect(mockClient.release).toHaveBeenCalledTimes(1);
    });

    it('при найме без зарплаты бросает ошибку до INSERT', async () => {
      mockClient.query
        .mockResolvedValueOnce(undefined) 
        .mockResolvedValueOnce({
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

      const inserts = mockClient.query.mock.calls.filter((call) =>
        call[0].includes('INSERT INTO hr_operations'),
      );
      expect(inserts).toHaveLength(0);
    });

    it('увольняет принятого сотрудника и пишет два лога', async () => {
      const created = { id: 'op2', operation_type: 'dismissal' };
      mockClient.query
        .mockResolvedValueOnce(undefined) 
        .mockResolvedValueOnce({
          rows: [{ id: 'e1', dismissed_at: null, department_id: 'd1' }],
          rowCount: 1,
        })
        .mockResolvedValueOnce({ rows: [], rowCount: 1 }) 
        .mockResolvedValueOnce({ rows: [created], rowCount: 1 }) 
        .mockResolvedValueOnce(undefined); // COMMIT

      const result = await service.create({
        employee_id: 'e1',
        operation_type: 'dismissal',
      } as any);

      expect(result).toEqual(created);
      expect(mockClient.query.mock.calls[2][0]).toContain('dismissed_at = now()');
      expect(mockLogger.logWithClient).toHaveBeenCalledTimes(2);
      expect(mockLogger.logWithClient).toHaveBeenLastCalledWith(
        mockClient,
        expect.objectContaining({
          entity_type: 'employee',
          field_name: 'dismissal',
        }),
      );
    });

    it('не уволит непринятого сотрудника', async () => {
      mockClient.query
        .mockResolvedValueOnce(undefined) 
        .mockResolvedValueOnce({
          rows: [{ id: 'e1', dismissed_at: null, department_id: null }],
          rowCount: 1,
        });

      await expect(
        service.create({ employee_id: 'e1', operation_type: 'dismissal' } as any),
      ).rejects.toThrow(BadRequestException);

      expect(mockClient.query).toHaveBeenCalledTimes(3);
    });

    it('бросает ошибку, если сотрудник не найден', async () => {
      mockClient.query
        .mockResolvedValueOnce(undefined) // BEGIN
        .mockResolvedValueOnce({ rows: [], rowCount: 0 });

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
      mockClient.query
        .mockResolvedValueOnce(undefined) 
        .mockResolvedValueOnce({
          rows: [{ id: 'op1', operation_type: 'hire', employee_id: 'e1' }],
          rowCount: 1,
        })
        .mockResolvedValueOnce({ rows: [], rowCount: 1 })
        .mockResolvedValueOnce({ rows: [updated], rowCount: 1 }) 
        .mockResolvedValueOnce(undefined); 

      const result = await service.update('op1', { operation_type: 'dismissal' } as any);

      expect(result.operation_type).toBe('dismissal');
      expect(mockClient.query.mock.calls[2][0]).toContain('dismissed_at = now()');
    });

    it('при пустых полях возвращает данные через findOne', async () => {
      const operation = { id: 'op1', operation_type: 'hire', employee_id: 'e1' };
      mockClient.query
        .mockResolvedValueOnce(undefined) // BEGIN
        .mockResolvedValueOnce({ rows: [operation], rowCount: 1 }) 
        .mockResolvedValueOnce(undefined); // ROLLBACK
      mockPool.query.mockResolvedValueOnce({ rows: [operation], rowCount: 1 }); 

      const result = await service.update('op1', {} as any);

      expect(result).toEqual(operation);
    });

    it('бросает 404, если операция не найдена', async () => {
      mockClient.query
        .mockResolvedValueOnce(undefined) // BEGIN
        .mockResolvedValueOnce({ rows: [], rowCount: 0 });
      // catch → ROLLBACK

      await expect(
        service.update('no-such-id', { salary: 5 } as any),
      ).rejects.toThrow(NotFoundException);

      expect(mockClient.release).toHaveBeenCalledTimes(1);
    });
  });

  describe('softDelete', () => {
    it('удаляет dismissal-операцию и возвращает сотрудника на работу', async () => {
      mockClient.query
        .mockResolvedValueOnce(undefined) 
        .mockResolvedValueOnce({
          rows: [{ id: 'op2', operation_type: 'dismissal', employee_id: 'e1' }],
          rowCount: 1,
        })
        .mockResolvedValueOnce({ rows: [], rowCount: 1 }) 
        .mockResolvedValueOnce({ rows: [], rowCount: 1 }) 
        .mockResolvedValueOnce(undefined); // COMMIT

      const result = await service.softDelete('op2');

      expect(result).toEqual({ message: 'Operation soft deleted' });
      expect(mockClient.query.mock.calls[2][0]).toContain('dismissed_at = NULL');
      expect(mockClient.query.mock.calls[3][0]).toContain('deleted_at = now()');
    });

    it('не трогает сотрудника при удалении обычной операции', async () => {
      mockClient.query
        .mockResolvedValueOnce(undefined) 
        .mockResolvedValueOnce({
          rows: [{ id: 'op1', operation_type: 'hire', employee_id: 'e1' }],
          rowCount: 1,
        })
        .mockResolvedValueOnce({ rows: [], rowCount: 1 }) 
        .mockResolvedValueOnce(undefined); 

      const result = await service.softDelete('op1');

      expect(result).toEqual({ message: 'Operation soft deleted' });
      const employeeUpdates = mockClient.query.mock.calls.filter((call) =>
        call[0].includes('UPDATE employees'),
      );
      expect(employeeUpdates).toHaveLength(0);
    });

    it('бросает 404, если операция не найдена', async () => {
      mockClient.query
        .mockResolvedValueOnce(undefined) // BEGIN
        .mockResolvedValueOnce({ rows: [], rowCount: 0 });

      await expect(service.softDelete('no-such-id')).rejects.toThrow(
        NotFoundException,
      );
      expect(mockClient.release).toHaveBeenCalledTimes(1);
    });
  });
});
