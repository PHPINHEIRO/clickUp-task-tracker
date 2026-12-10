import { describe, expect, it } from 'vitest';
import { elapsedSeconds, formatClock, formatGoalHours, formatHm, formatTime } from './timer';

describe('elapsedSeconds', () => {
  it('conta segundos inteiros desde o início', () => {
    expect(elapsedSeconds(1_000, 4_500)).toBe(3);
  });
  it('nunca fica negativo (relógio adiantado no servidor)', () => {
    expect(elapsedSeconds(10_000, 4_000)).toBe(0);
  });
});

describe('formatTime', () => {
  it('formata HH:MM:SS', () => {
    expect(formatTime(3725)).toBe('01:02:05');
    expect(formatTime(-5)).toBe('00:00:00');
  });
});

describe('formatHm', () => {
  it('formata horas e minutos compactos', () => {
    expect(formatHm(0)).toBe('0h00');
    expect(formatHm(3660)).toBe('1h01');
    expect(formatHm(16200)).toBe('4h30');
  });
});

describe('formatGoalHours', () => {
  it('usa dois dígitos para inteiros e vírgula para decimais', () => {
    expect(formatGoalHours(8)).toBe('08h');
    expect(formatGoalHours(184)).toBe('184h');
    expect(formatGoalHours(7.5)).toBe('7,5h');
  });
});

describe('formatClock', () => {
  it('mostra HH:MM no fuso pedido', () => {
    expect(formatClock(Date.parse('2026-12-10T18:05:00Z'), 'America/Sao_Paulo')).toBe('15:05');
  });
});
