import { useEffect, useState } from 'react';

export type DeliveryTiming = {
  label: string;
  variant: 'success' | 'warning' | 'danger' | 'dark';
  lateDays: number;
};

/**
 * Devuelve la fecha calendario del negocio usando la zona horaria de Ecuador.
 *
 * @param date Instante a convertir; por defecto, la hora actual.
 * @returns Fecha en formato YYYY-MM-DD.
 */
export const getBusinessDate = (date = new Date()): string => {
  const parts = new Intl.DateTimeFormat('en', {
    timeZone: 'America/Guayaquil',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date);
  const values = Object.fromEntries(parts.map(part => [part.type, part.value]));
  return `${values.year}-${values.month}-${values.day}`;
};

/**
 * Compara fechas calendario, evitando diferencias causadas por la zona local
 * del navegador o por el horario UTC de la base de datos.
 *
 * @param deliveryDate Fecha comprometida DATEONLY.
 * @param today Fecha actual del negocio en formato YYYY-MM-DD.
 * @returns Días de retraso, cero si vence hoy, negativo si sigue a tiempo; null si inválida.
 */
export const getDeliveryDelayDays = (deliveryDate: string | null | undefined, today = getBusinessDate()): number | null => {
  if (!deliveryDate || !/^\d{4}-\d{2}-\d{2}$/.test(deliveryDate) || !/^\d{4}-\d{2}-\d{2}$/.test(today)) return null;
  const [deliveryYear, deliveryMonth, deliveryDay] = deliveryDate.split('-').map(Number);
  const [todayYear, todayMonth, todayDay] = today.split('-').map(Number);
  const due = Date.UTC(deliveryYear, deliveryMonth - 1, deliveryDay);
  const current = Date.UTC(todayYear, todayMonth - 1, todayDay);
  if (
    !Number.isFinite(due)
    || !Number.isFinite(current)
    || new Date(due).toISOString().slice(0, 10) !== deliveryDate
    || new Date(current).toISOString().slice(0, 10) !== today
  ) return null;
  return Math.floor((current - due) / 86_400_000);
};

/**
 * Genera una etiqueta compacta para el atraso de una línea aún no entregada.
 *
 * @param deliveryDate Fecha comprometida.
 * @param remaining Cantidad que sigue pendiente de entrega.
 * @param today Fecha calendario actual del negocio.
 * @returns Etiqueta y color, o null si está entregado o no tiene fecha.
 */
export const getDeliveryTiming = (
  deliveryDate: string | null | undefined,
  remaining: number,
  today = getBusinessDate(),
): DeliveryTiming | null => {
  if (remaining <= 0) return null;
  const lateDays = getDeliveryDelayDays(deliveryDate, today);
  if (lateDays === null) return null;
  if (lateDays < 0) return { label: 'A tiempo', variant: 'success', lateDays };
  if (lateDays === 0) return { label: 'Vence hoy', variant: 'warning', lateDays };
  return {
    label: `${lateDays} día${lateDays === 1 ? '' : 's'} de retraso`,
    variant: lateDays >= 7 ? 'dark' : 'danger',
    lateDays,
  };
};

/**
 * Mantiene la fecha comercial de hoy actualizada si el módulo permanece abierto.
 *
 * @returns Fecha calendario del negocio en formato YYYY-MM-DD.
 */
export const useBusinessDate = (): string => {
  const [today, setToday] = useState(getBusinessDate);
  useEffect(() => {
    const timer = window.setInterval(() => setToday(getBusinessDate()), 60_000);
    return () => window.clearInterval(timer);
  }, []);
  return today;
};
