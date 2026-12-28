import React from 'react';

export interface DeskNodeProps {
  id: string;
  code: string;
  x: number;
  y: number;
  width: number;
  height: number;
  status: 'available' | 'booked';
  isSelected: boolean;
  onClick: (deskId: string) => void;
}

export const DeskNode: React.FC<DeskNodeProps> = ({
  id,
  code,
  x,
  y,
  width,
  height,
  status,
  isSelected,
  onClick
}) => {
  // Determine fill and stroke based on state:
  // Red = occupied/booked, Green = available, Blue = selected
  let fillColor = '#10B981'; // Green (available)
  let strokeColor = '#047857';

  if (status === 'booked') {
    fillColor = '#EF4444'; // Red (occupied)
    strokeColor = '#B91C1C';
  }

  if (isSelected) {
    fillColor = '#3B82F6'; // Blue (selected)
    strokeColor = '#1D4ED8';
  }

  const handleClick = (e: React.MouseEvent) => {
    e.stopPropagation();
    onClick(id);
  };

  return (
    <g
      data-testid={`desk-node-${id}`}
      data-desk-code={code}
      data-status={status}
      transform={`translate(${x}, ${y})`}
      onClick={handleClick}
      role="button"
      tabIndex={0}
      aria-label={`Desk ${code}, status: ${status}`}
      style={{ cursor: status === 'available' ? 'pointer' : 'default' }}
    >
      <rect
        width={width}
        height={height}
        rx={6}
        ry={6}
        fill={fillColor}
        stroke={strokeColor}
        strokeWidth={isSelected ? 3 : 1.5}
        className="transition-colors duration-200"
      />
      <text
        x={width / 2}
        y={height / 2 + 4}
        textAnchor="middle"
        fill="#FFFFFF"
        fontSize={Math.max(10, Math.min(width / 3.5, 14))}
        fontWeight="600"
        pointerEvents="none"
      >
        {code}
      </text>
    </g>
  );
};
