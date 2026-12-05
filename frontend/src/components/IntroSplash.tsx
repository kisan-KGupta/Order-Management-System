import { useEffect, useState } from 'react';
import { Brand } from './ui/Brand.tsx';

interface IntroSplashProps {
  ready: boolean;
  onComplete: () => void;
}

export function IntroSplash({ ready, onComplete }: IntroSplashProps) {
  const [animDone, setAnimDone] = useState(false);
  const [exiting, setExiting] = useState(false);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setAnimDone(true);
    }, 1950);
    return () => window.clearTimeout(timer);
  }, []);

  useEffect(() => {
    if (!animDone || !ready) return;
    setExiting(true);
    const fadeTimer = window.setTimeout(() => {
      onComplete();
    }, 320);
    return () => window.clearTimeout(fadeTimer);
  }, [animDone, ready, onComplete]);

  return (
    <div
      className={'intro-splash' + (exiting ? ' is-exiting' : '')}
      role="status"
      aria-live="polite"
      aria-label="Preparing your IOMS workspace"
    >
      <div className="intro-stage">
        <div className="intro-brand">
          <Brand />
        </div>

        <div className="intro-scene" aria-hidden="true">
          <svg className="intro-svg" viewBox="0 0 420 140" fill="none">
            {/* Ground line */}
            <line x1="16" y1="116" x2="404" y2="116" stroke="#E5E5E8" strokeWidth="1.5" />

            {/* Minimal warehouse shelf on right */}
            <g className="intro-shelf">
              <rect x="292" y="34" width="96" height="82" rx="4" fill="#FFFFFF" stroke="#E5E5E8" strokeWidth="1.5" />
              <line x1="292" y1="62" x2="388" y2="62" stroke="#E5E5E8" strokeWidth="1.5" />
              <line x1="292" y1="90" x2="388" y2="90" stroke="#E5E5E8" strokeWidth="1.5" />
              <rect x="304" y="44" width="22" height="18" rx="2" fill="#EEEEF0" stroke="#D4D4D8" />
              <rect x="332" y="40" width="26" height="22" rx="2" fill="#B9BAC2" />
              <rect x="364" y="46" width="14" height="16" rx="2" fill="#EEEEF0" stroke="#D4D4D8" />
              <rect x="304" y="70" width="28" height="20" rx="2" fill="#B9BAC2" />
              <rect x="338" y="72" width="20" height="18" rx="2" fill="#EEEEF0" stroke="#D4D4D8" />
            </g>

            {/* Parcel moving from shelf into van */}
            <rect className="intro-parcel" x="268" y="84" width="20" height="16" rx="2" fill="#B9BAC2" stroke="#34343A" strokeWidth="1.2" />

            {/* Delivery van entering from left, stopping, then departing */}
            <g className="intro-van">
              <rect x="24" y="54" width="108" height="48" rx="6" fill="#FFFFFF" stroke="#34343A" strokeWidth="1.8" />
              <path d="M132 66h28l16 14v22h-44V66Z" fill="#EEEEF0" stroke="#34343A" strokeWidth="1.8" />
              <path d="M140 72h16l10 10h-26V72Z" fill="#FFFFFF" stroke="#E5E5E8" strokeWidth="1" />
              <text
                x="78"
                y="83"
                textAnchor="middle"
                fill="#18181B"
                fontSize="12"
                fontWeight="600"
                letterSpacing="0.1em"
                fontFamily="Geist, system-ui, sans-serif"
              >
                IOMS
              </text>
              <g className="intro-wheel-a">
                <circle cx="52" cy="104" r="10" fill="#18181B" />
                <circle cx="52" cy="104" r="4" fill="#B9BAC2" />
                <line x1="52" y1="96" x2="52" y2="112" stroke="#34343A" strokeWidth="1.2" />
              </g>
              <g className="intro-wheel-b">
                <circle cx="152" cy="104" r="10" fill="#18181B" />
                <circle cx="152" cy="104" r="4" fill="#B9BAC2" />
                <line x1="152" y1="96" x2="152" y2="112" stroke="#34343A" strokeWidth="1.2" />
              </g>
            </g>
          </svg>
        </div>

        <div className="intro-copy">
          <h2>Everything in motion.</h2>
          <p>Your workspace is getting ready.</p>
        </div>
      </div>
    </div>
  );
}
