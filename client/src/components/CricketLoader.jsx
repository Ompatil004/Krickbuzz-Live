export default function CricketLoader({ message = 'Loading live match centre...' }) {
  return (
    <div
      className="py-16 flex flex-col items-center justify-center gap-4 text-center"
      role="status"
      aria-live="polite"
    >
      <style>{`
        @keyframes batSwing {
          0%, 100% { transform: rotate(-28deg); }
          45% { transform: rotate(16deg); }
          60% { transform: rotate(8deg); }
        }
        @keyframes ballFlight {
          0% { transform: translate(34px, -18px) scale(0.9); opacity: 0.75; }
          45% { transform: translate(-2px, 4px) scale(1); opacity: 1; }
          75% { transform: translate(26px, -24px) scale(0.95); opacity: 1; }
          100% { transform: translate(34px, -18px) scale(0.9); opacity: 0.75; }
        }
        @keyframes pitchPulse {
          0%, 100% { opacity: 0.35; transform: scaleX(0.92); }
          50% { opacity: 0.75; transform: scaleX(1); }
        }
        .cricket-bat-swing {
          transform-origin: 28px 14px;
          animation: batSwing 1.35s ease-in-out infinite;
        }
        .cricket-ball-flight {
          animation: ballFlight 1.35s ease-in-out infinite;
        }
        .cricket-pitch-pulse {
          transform-origin: center;
          animation: pitchPulse 1.35s ease-in-out infinite;
        }
        @media (prefers-reduced-motion: reduce) {
          .cricket-bat-swing,
          .cricket-ball-flight,
          .cricket-pitch-pulse {
            animation: none;
          }
        }
      `}</style>

      <svg
        width="96"
        height="72"
        viewBox="0 0 96 72"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
        className="drop-shadow-[0_6px_16px_rgba(16,185,129,0.2)]"
      >
        {/* Pitch / Crease */}
        <line
          x1="16"
          y1="62"
          x2="80"
          y2="62"
          stroke="#334155"
          strokeWidth="3"
          strokeLinecap="round"
          className="cricket-pitch-pulse"
        />

        {/* Swinging Cricket Bat */}
        <g className="cricket-bat-swing">
          {/* Handle */}
          <rect x="25" y="6" width="5" height="16" rx="2.5" fill="#10b981" />
          {/* Grip stripes */}
          <rect x="25" y="8" width="5" height="2" fill="#064e3b" />
          <rect x="25" y="13" width="5" height="2" fill="#064e3b" />
          {/* Blade */}
          <path
            d="M22 22C22 20.8954 22.8954 20 24 20H31C32.1046 20 33 20.8954 33 22V48C33 50.7614 30.7614 53 28 53H27C24.2386 53 22 50.7614 22 48V22Z"
            fill="#f59e0b"
            stroke="#fbbf24"
            strokeWidth="1.2"
          />
          {/* Bat ridge */}
          <line x1="27.5" y1="22" x2="27.5" y2="50" stroke="#d97706" strokeWidth="1.5" strokeLinecap="round" />
        </g>

        {/* Cricket Ball */}
        <g className="cricket-ball-flight">
          <circle cx="44" cy="40" r="6.5" fill="#e11d48" stroke="#fda4af" strokeWidth="1" />
          {/* Seam */}
          <path
            d="M40.5 36.5C42.5 38.5 45.5 41.5 47.5 43.5"
            stroke="#fff1f2"
            strokeWidth="1.1"
            strokeLinecap="round"
            strokeDasharray="1.5 1.5"
          />
        </g>
      </svg>

      <p className="text-sm font-medium text-slate-300 tracking-wide">{message}</p>
    </div>
  );
}
