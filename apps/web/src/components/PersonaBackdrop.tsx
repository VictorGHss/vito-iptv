import React from 'react';

interface PersonaBackdropProps {
  readonly lowRam?: boolean;
}

/**
 * Fundo ambiente inspirado na estética Persona (Victor-Portfolio):
 * dois brilhos azuis lentos, trama halftone diagonal, linha slash e bolhas sutis.
 * Em TV Boxes de baixa RAM, omite animações contínuas para poupar GPU/compositor.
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
      }}
    >
      {/* Brilho superior direito */}
      <div
        className="vito-backdrop-anim"
        style={{
          position: 'absolute',
          top: '-18%',
          right: '-8%',
          width: '54vw',
          height: '54vw',
          maxWidth: '720px',
          maxHeight: '720px',
          borderRadius: '50%',
          opacity: 0.42,
          background:
            'radial-gradient(circle, rgba(14, 124, 255, 0.28) 0%, rgba(60, 226, 255, 0.08) 48%, transparent 72%)',
          animation: lowRam ? 'none' : 'vitoDriftA 32s ease-in-out infinite alternate',
        }}
      />

      {/* Brilho inferior esquerdo */}
      <div
        className="vito-backdrop-anim"
        style={{
          position: 'absolute',
          bottom: '-22%',
          left: '-12%',
          width: '48vw',
          height: '48vw',
          maxWidth: '640px',
          maxHeight: '640px',
          borderRadius: '50%',
          opacity: 0.42,
          background:
            'radial-gradient(circle, rgba(16, 43, 87, 0.52) 0%, rgba(14, 124, 255, 0.14) 52%, transparent 74%)',
          animation: lowRam ? 'none' : 'vitoDriftB 38s ease-in-out infinite alternate',
        }}
      />

      {/* Trama halftone diagonal no canto superior direito */}
      <div
        style={{
          position: 'absolute',
          top: 0,
          right: 0,
          width: '44vw',
          maxWidth: '580px',
          height: '400px',
          backgroundImage: 'radial-gradient(rgba(60, 226, 255, 0.18) 1.35px, transparent 1.35px)',
          backgroundSize: '12px 12px',
          clipPath: 'polygon(38% 0, 100% 0, 100% 82%, 76% 45%)',
          opacity: 0.48,
        }}
      />

      {/* Linha slash diagonal azul -> vermelho */}
      <div
        style={{
          position: 'absolute',
          top: '-10vh',
          right: '24vw',
          width: '1px',
          height: '130vh',
          background:
            'linear-gradient(180deg, transparent 0%, rgba(60, 226, 255, 0.18) 35%, rgba(255, 46, 84, 0.2) 72%, transparent 100%)',
          transform: 'rotate(16deg)',
        }}
      />

      {/* Bolhas discretas (desativadas em low-RAM) */}
      {!lowRam && (
        <>
          {[
            { left: '14%', size: 10, delay: '0s' },
            { left: '58%', size: 15, delay: '8s' },
            { left: '86%', size: 8, delay: '16s' },
          ].map((b, i) => (
            <span
              key={i}
              className="vito-backdrop-anim"
              style={{
                position: 'absolute',
                left: b.left,
                bottom: '-28px',
                width: `${b.size}px`,
                height: `${b.size}px`,
                borderRadius: '999px',
                border: '1px solid rgba(60, 226, 255, 0.22)',
                background:
                  'radial-gradient(circle at 30% 30%, rgba(245, 250, 255, 0.22), transparent 70%)',
                animation: `vitoRise 26s linear ${b.delay} infinite`,
              }}
            />
          ))}
        </>
      )}
    </div>
  );
};
