import React from 'react';

interface WaveTransitionOverlayProps {
  readonly transitionKey: number;
  readonly visible: boolean;
  readonly disabled?: boolean;
}

/**
 * Transição sutil e rápida em gradiente elétrico/ciano (360ms, apenas opacity/transform).
 */
export const WaveTransitionOverlay: React.FC<WaveTransitionOverlayProps> = ({
  transitionKey,
  visible,
  disabled = false,
}) => {
  if (!visible || disabled) return null;

  return (
    <div
      key={transitionKey}
      aria-hidden="true"
      style={{
        position: 'fixed',
        top: 0,
        right: 0,
        bottom: 0,
        left: 0,
        zIndex: 9999,
        pointerEvents: 'none',
        overflow: 'hidden',
      }}
    >
      <div
        className="vito-wave-sheet"
        style={{
          position: 'absolute',
          inset: 0,
          background:
            'linear-gradient(180deg, rgba(56, 189, 248, 0.14) 0%, rgba(14, 124, 255, 0.28) 26%, #050c18 52%, rgba(11, 22, 41, 0.94) 100%)',
          willChange: 'transform, opacity',
        }}
      />
    </div>
  );
};
