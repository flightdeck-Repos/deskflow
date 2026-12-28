import React from 'react';

export interface RoomNodeProps {
  id: string;
  name: string;
  capacity: number;
  x: number;
  y: number;
  width: number;
  height: number;
  status: 'available' | 'booked';
  isSelected: boolean;
  onClick: (roomId: string) => void;
}

export const RoomNode: React.FC<RoomNodeProps> = ({
  id,
  name,
  capacity,
  x,
  y,
  width,
  height,
  status,
  isSelected,
  onClick
}) => {
  let fillColor = '#ECFDF5'; // Light green
  let strokeColor = '#10B981'; // Green border

  if (status === 'booked') {
    fillColor = '#FEF2F2'; // Light red
    strokeColor = '#EF4444'; // Red border
  }

  if (isSelected) {
    fillColor = '#EFF6FF'; // Light blue
    strokeColor = '#3B82F6'; // Blue border
  }

  const handleClick = (e: React.MouseEvent) => {
    e.stopPropagation();
    onClick(id);
  };

  return (
    <g
      data-testid={`room-node-${id}`}
      data-room-name={name}
      data-status={status}
      transform={`translate(${x}, ${y})`}
      onClick={handleClick}
      role="button"
      tabIndex={0}
      aria-label={`Meeting Room ${name}, capacity ${capacity}, status: ${status}`}
      style={{ cursor: 'pointer' }}
    >
      <rect
        width={width}
        height={height}
        rx={8}
        ry={8}
        fill={fillColor}
        stroke={strokeColor}
        strokeWidth={isSelected ? 3 : 1.5}
        strokeDasharray={status === 'booked' ? '4 2' : undefined}
      />
      <text
        x={width / 2}
        y={height / 2 - 4}
        textAnchor="middle"
        fill="#1F2937"
        fontSize={13}
        fontWeight="bold"
        pointerEvents="none"
      >
        {name}
      </text>
      <text
        x={width / 2}
        y={height / 2 + 14}
        textAnchor="middle"
        fill="#4B5563"
        fontSize={11}
        pointerEvents="none"
      >
        Cap: {capacity}
      </text>
    </g>
  );
};
