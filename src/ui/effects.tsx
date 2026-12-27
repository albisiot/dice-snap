// Gli effetti visivi che stanno sopra il tabellone: le scintille fra una carta e l'altra e la pioggia di Dadi della vittoria.
import { useLayoutEffect, useRef, useState, type CSSProperties } from 'react';
import { Die } from './common';
import type { RevealFx } from './revealFx';

interface Spark {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

/**
 * Le scintille di un passo: partono dalla carta (o dall'Evento) che fa l'effetto e arrivano a quelle che lo ricevono.
 * Va montato di nuovo a ogni passo: misura le carte dove sono adesso, una volta sola.
 */
export function Sparks({ fx, from, color }: { fx: RevealFx; from: number; color?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const [sparks, setSparks] = useState<Spark[]>([]);
  useLayoutEffect(() => {
    const match = ref.current?.parentElement;
    if (!match) return;
    const center = (sel: string) => {
      const r = match.querySelector(sel)?.getBoundingClientRect();
      return r && r.width > 0 ? { x: r.left + r.width / 2, y: r.top + r.height / 2 } : null;
    };
    const a = center(fx.srcEvent ? '.zevent.shown' : `[data-uid="${from}"]`);
    if (!a) return;
    const hand = match.querySelector('.hand')?.getBoundingClientRect();
    const units = [...[...fx.units].map(([uid, f]) => ({ uid, f })), ...fx.ghosts.map((g) => ({ uid: g.u.uid, f: g.fx }))];
    const cards = [...[...fx.hand].map(([hid, f]) => ({ hid, f })), ...fx.handGhosts.map((g) => ({ hid: g.h.hid, f: g.fx }))];
    const targets = [
      ...units.filter((t) => t.f.hit).map((t) => center(`[data-uid="${t.uid}"]`)),
      // La mano scorre: le carte fuori vista non si inseguono.
      ...cards.filter((t) => t.f.hit).map((t) => center(`[data-hid="${t.hid}"]`)).filter((p) => !!p && !!hand && p.x > hand.left && p.x < hand.right),
    ];
    setSparks(targets.flatMap((b) => (b ? [{ x0: a.x, y0: a.y, x1: b.x, y1: b.y }] : [])));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return (
    <div className="sparks" ref={ref} style={color ? ({ '--fxc': color } as CSSProperties) : undefined} aria-hidden>
      {sparks.map((s, i) => (
        <i
          key={i}
          className="spark"
          style={
            {
              '--x0': `${s.x0}px`,
              '--y0': `${s.y0}px`,
              '--x1': `${s.x1}px`,
              '--y1': `${s.y1}px`,
              '--a': `${Math.atan2(s.y1 - s.y0, s.x1 - s.x0)}rad`,
            } as CSSProperties
          }
        />
      ))}
    </div>
  );
}

const TONES = ['gold', 'plain', 'up', 'gold', 'down'] as const;

/** Vittoria: una pioggia di Dadi dietro la finestra dell'esito. Cade una volta sola. */
export function DiceRain() {
  return (
    <div className="dicerain" aria-hidden>
      {Array.from({ length: 28 }, (_, i) => (
        <span
          key={i}
          style={
            {
              left: `${(i * 37 + 4) % 97}%`,
              '--wait': `${((i * 53) % 100) / 70}s`,
              '--fall': `${2 + ((i * 29) % 10) / 8}s`,
              '--spin': `${(i % 2 ? 1 : -1) * (260 + ((i * 71) % 300))}deg`,
            } as CSSProperties
          }
        >
          <Die n={1 + ((i * 5) % 6)} size={20 + ((i * 7) % 18)} tone={TONES[i % TONES.length]} />
        </span>
      ))}
    </div>
  );
}
