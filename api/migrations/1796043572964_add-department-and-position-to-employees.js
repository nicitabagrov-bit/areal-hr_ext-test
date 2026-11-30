export const up = (pgm) => {
  pgm.addColumns('employees', {
    department_id: {
      type: 'uuid',
      references: 'departments',
      onDelete: 'SET NULL',
    },
    position_id: {
      type: 'uuid',
      references: 'positions',
      onDelete: 'SET NULL',
    },
  }, { ifNotExists: true }); // <-- Важно: проверка на существование
};

export const down = (pgm) => {
  pgm.dropColumns('employees', ['department_id', 'position_id']);
};