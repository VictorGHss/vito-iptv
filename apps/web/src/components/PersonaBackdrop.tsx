import React from 'react';

interface PersonaBackdropProps {
  readonly lowRam?: boolean;
}

/**
 * Fundo ambiente discreto em midnight blue (#050c18) com iluminação elétrica sutil.
 * Zero halftones, zero slashes, zero bolhas e zero backdrop-filter (Chrome 60+ / TV Box).
 */
export const PersonaBackdrop: React.FC<PersonaBackdropProps> = ({ lowRam = false }) => {
  return (
    <div
      aria-hidden="true"
      style={{
        position: 'fixed',
        top: 0,
        right: 0,
        bottom: 0,
        left: 0,
        zIndex: 0,
        pointerEvents: 'none',
        overflow: 'hidden',
        background: lowRam
          ? '#050c18'
          : 'radial-gradient(circle at 88% -8%, rgba(14, 124, 255, 0.14) 0%, rgba(14, 124, 255, 0.04) 32%, transparent 62%), radial-gradient(circle at -8% 108%, rgba(14, 124, 255, 0.1) 0%, transparent 55%), #050c18',
      }}
    />
  );
};
