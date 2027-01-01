import React from 'react';

interface WaveTransitionOverlayProps {
  readonly transitionKey: number;
  readonly visible: boolean;
  readonly disabled?: boolean;
}

const BUBBLES = [
  { left: '14%', size: 20, delay: '40ms' },
  { left: '34%', size: 14, delay: '110ms' },
  { left: '52%', size: 24, delay: '20ms' },
  { left: '72%', size: 16, delay: '90ms' },
  { left: '88%', size: 10, delay: '140ms' },
];

/**
 * Transição de tela em onda azul/ciano inspirada no PageTransitionOverlay do Victor-Portfolio,
 * implementada em CSS puro (transform/opacity) sem dependências pesadas.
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
          left: '-4vw',
          width: '108vw',
          top: 0,
          height: '152vh',
          willChange: 'transform',
        }}
      >
        <svg
          viewBox="0 0 1440 190"
          preserveAspectRatio="none"
          style={{ display: 'block', width: '100%', height: '18vh', marginBottom: '-2px' }}
        >
          <path
            d="M0,118 C240,26 470,178 740,86 C1010,-4 1230,148 1440,64 L1440,190 L0,190 Z"
            fill="#3ce2ff"
            fillOpacity="0.9"
          />
          <path
            d="M0,142 C290,62 560,188 860,108 C1120,38 1310,152 1440,98 L1440,190 L0,190 Z"
            fill="#0e7cff"
          />
          <path
            d="M0,164 C340,108 640,192 980,136 C1190,102 1340,166 1440,138 L1440,190 L0,190 Z"
            fill="#092147"
          />
        </svg>

        <div
          style={{
            width: '100%',
            height: '116vh',
            background:
              'linear-gradient(180deg, #092147 0%, #06152d 35%, #040b16 75%, #081d3d 100%)',
          }}
        />

        <svg
          viewBox="0 0 1440 190"
          preserveAspectRatio="none"
          style={{ display: 'block', width: '100%', height: '18vh', marginTop: '-2px' }}
        >
          <path
            d="M0,0 L1440,0 L1440,94 C1190,172 930,28 650,114 C380,196 170,58 0,126 Z"
            fill="#0e7cff"
          />
          <path
            d="M0,0 L1440,0 L1440,56 C1160,132 900,10 620,82 C350,152 150,34 0,88 Z"
            fill="#081d3d"
          />
        </svg>
      </div>

      {BUBBLES.map((b, idx) => (
        <div
          key={idx}
          className="vito-wave-bubble"
          style={{
            position: 'absolute',
            left: b.left,
            bottom: `-${b.size + 16}px`,
            width: `${b.size}px`,
            height: `${b.size}px`,
            borderRadius: '999px',
            border: '1.5px solid rgba(196, 246, 255, 0.8)',
            background:
              'radial-gradient(circle at 30% 28%, rgba(255, 255, 255, 0.9) 0%, rgba(60, 226, 255, 0.36) 54%, rgba(14, 124, 255, 0.08) 85%)',
            animationDelay: b.delay,
          }}
        />
      ))}
    </div>
  );
};
