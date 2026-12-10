import React from 'react';
import type { DevCardType, PlayerColor, Resource, Terrain } from '@catan/engine';

export const RESOURCE_META: Record<
  Resource,
  { label: string; short: string; color: string; bg: string; hexFill: string }
> = {
  wood: { label: 'Лес', short: 'Лес', color: '#4ade80', bg: '#1e4d36', hexFill: '#2d6a4f' },
  brick: { label: 'Глина', short: 'Глина', color: '#fb923c', bg: '#7c3322', hexFill: '#b5533c' },
  sheep: { label: 'Овца', short: 'Овца', color: '#a3e635', bg: '#3e6226', hexFill: '#74a852' },
  wheat: { label: 'Пшеница', short: 'Зерно', color: '#facc15', bg: '#785a18', hexFill: '#d9a441' },
  ore: { label: 'Руда', short: 'Руда', color: '#cbd5e1', bg: '#384654', hexFill: '#5c6b7a' },
};

export const TERRAIN_FILL: Record<Terrain, string> = {
  wood: '#2d6a4f',
  brick: '#b5533c',
  sheep: '#74a852',
  wheat: '#d9a441',
  ore: '#5c6b7a',
  desert: '#c9b486',
};

export const PLAYER_COLOR_HEX: Record<PlayerColor, { fill: string; stroke: string; label: string }> = {
  red: { fill: '#e5484d', stroke: '#7f1d1d', label: 'Красный' },
  blue: { fill: '#3b82f6', stroke: '#1e3a8a', label: 'Синий' },
  orange: { fill: '#f97316', stroke: '#7c2d12', label: 'Оранжевый' },
  white: { fill: '#f1f5f9', stroke: '#334155', label: 'Белый' },
  green: { fill: '#22c55e', stroke: '#14532d', label: 'Зелёный' },
  brown: { fill: '#a16207', stroke: '#451a03', label: 'Коричневый' },
};

export const DEV_CARD_META: Record<DevCardType, { label: string; desc: string }> = {
  knight: { label: 'Рыцарь', desc: 'Переставить разбойника и украсть карту' },
  victory_point: { label: 'Победное очко', desc: '+1 ПО (учитывается автоматически)' },
  road_building: { label: 'Строительство дорог', desc: 'Построить 2 бесплатные дороги' },
  year_of_plenty: { label: 'Изобретение', desc: 'Взять любые 2 ресурса из банка' },
  monopoly: { label: 'Монополия', desc: 'Забрать все карты выбранного ресурса у соперников' },
};

export const ResourceIcon: React.FC<{ resource: Resource; className?: string }> = ({
  resource,
  className = 'w-4 h-4',
}) => {
  switch (resource) {
    case 'wood':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className={className}>
          <path d="M12 3L6 12h4l-3 6h10l-3-6h4L12 3z" />
          <path d="M12 18v3" />
        </svg>
      );
    case 'brick':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className={className}>
          <rect x="3" y="5" width="18" height="14" rx="2" />
          <path d="M3 10h18M3 14h18M9 5v5M15 10v4M11 14v5" />
        </svg>
      );
    case 'sheep':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className={className}>
          <path d="M6 14a4 4 0 0 1-.5-7.9A4.5 4.5 0 0 1 14 5a4 4 0 0 1 4.5 6.3A3.5 3.5 0 0 1 17 17H7a3 3 0 0 1-1-3Z" />
          <path d="M9 17v3M15 17v3" />
        </svg>
      );
    case 'wheat':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className={className}>
          <path d="M12 21V5" />
          <path d="M12 7c-2.5 0-4-1.5-4-3 2.5 0 4 1.5 4 3Z" />
          <path d="M12 7c2.5 0 4-1.5 4-3-2.5 0-4 1.5-4 3Z" />
          <path d="M12 12c-2.5 0-4-1.5-4-3 2.5 0 4 1.5 4 3Z" />
          <path d="M12 12c2.5 0 4-1.5 4-3-2.5 0-4 1.5-4 3Z" />
          <path d="M12 17c-2.5 0-4-1.5-4-3 2.5 0 4 1.5 4 3Z" />
          <path d="M12 17c2.5 0 4-1.5 4-3-2.5 0-4 1.5-4 3Z" />
        </svg>
      );
    case 'ore':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className={className}>
          <polygon points="4,18 9,7 14,12 17,9 21,18" />
        </svg>
      );
  }
};

export const DiceFace: React.FC<{ value: number; className?: string }> = ({
  value,
  className = 'w-9 h-9',
}) => {
  const pips: Record<number, Array<[number, number]>> = {
    1: [[12, 12]],
    2: [[7, 7], [17, 17]],
    3: [[7, 7], [12, 12], [17, 17]],
    4: [[7, 7], [17, 7], [7, 17], [17, 17]],
    5: [[7, 7], [17, 7], [12, 12], [7, 17], [17, 17]],
    6: [[7, 6.5], [17, 6.5], [7, 12], [17, 12], [7, 17.5], [17, 17.5]],
  };
  return (
    <svg viewBox="0 0 24 24" className={className}>
      <rect x="1.5" y="1.5" width="21" height="21" rx="4.5" fill="#f8f2e4" stroke="#cbd5e1" strokeWidth="1.2" />
      {(pips[value] ?? []).map(([cx, cy], i) => (
        <circle key={i} cx={cx} cy={cy} r="2.1" fill={value === 1 ? '#c83232' : '#1e293b'} />
      ))}
    </svg>
  );
};

export const SoundIcon: React.FC<{ muted: boolean; className?: string }> = ({
  muted,
  className = 'w-4 h-4',
}) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className={className}>
    <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" />
    {muted ? (
      <path d="M22 9l-6 6M16 9l6 6" />
    ) : (
      <path d="M15.5 8.5a5 5 0 0 1 0 7M19 5a9.5 9.5 0 0 1 0 14" />
    )}
  </svg>
);
