export default function TeamFlag({ shortName = 'IND', name = '', className = 'w-12 h-12 rounded-full object-cover border-2 border-white/20 shrink-0 shadow-md' }) {
  const code = String(shortName || 'IND').toUpperCase();

  if (code === 'IND') {
    return <img src="/images/flag-ind.png" alt={`${name || 'India'} flag`} className={className} />;
  }
  if (code === 'AUS') {
    return <img src="/images/flag-aus.png" alt={`${name || 'Australia'} flag`} className={className} />;
  }

  return (
    <span
      role="img"
      aria-label={`${name || code} flag`}
      className={`inline-flex items-center justify-center overflow-hidden bg-slate-900 ${className}`}
    >
      {code === 'ENG' && (
        <svg viewBox="0 0 60 60" className="w-full h-full">
          <rect width="60" height="60" fill="#ffffff" />
          <rect x="24" width="12" height="60" fill="#cf142b" />
          <rect y="24" width="60" height="12" fill="#cf142b" />
        </svg>
      )}
      {code === 'SA' && (
        <svg viewBox="0 0 60 60" className="w-full h-full">
          <rect width="60" height="30" fill="#e03c31" />
          <rect y="30" width="60" height="30" fill="#001489" />
          <polygon points="0,0 32,30 0,60" fill="#000000" />
          <polyline points="0,4 28,30 60,30" fill="none" stroke="#ffb81c" strokeWidth="10" />
          <polyline points="0,0 30,30 60,30" fill="none" stroke="#007749" strokeWidth="10" />
          <polyline points="0,60 30,30 60,30" fill="none" stroke="#007749" strokeWidth="10" />
        </svg>
      )}
      {code === 'NZ' && (
        <svg viewBox="0 0 60 60" className="w-full h-full">
          <rect width="60" height="60" fill="#012169" />
          <rect x="11" width="6" height="28" fill="#fff" />
          <rect y="11" width="28" height="6" fill="#fff" />
          <rect x="12.5" width="3" height="28" fill="#c8102e" />
          <rect y="12.5" width="28" height="3" fill="#c8102e" />
          <circle cx="44" cy="18" r="3" fill="#c8102e" stroke="#fff" strokeWidth="1" />
          <circle cx="37" cy="30" r="3" fill="#c8102e" stroke="#fff" strokeWidth="1" />
          <circle cx="51" cy="30" r="3" fill="#c8102e" stroke="#fff" strokeWidth="1" />
          <circle cx="44" cy="44" r="3.5" fill="#c8102e" stroke="#fff" strokeWidth="1" />
        </svg>
      )}
      {code === 'SL' && (
        <svg viewBox="0 0 60 60" className="w-full h-full">
          <rect width="60" height="60" fill="#ffbe29" />
          <rect x="4" y="4" width="10" height="52" fill="#00534e" />
          <rect x="14" y="4" width="10" height="52" fill="#eb7400" />
          <rect x="26" y="4" width="30" height="52" fill="#8d153a" />
          <circle cx="41" cy="30" r="8" fill="#ffbe29" />
        </svg>
      )}
      {code === 'BAN' && (
        <svg viewBox="0 0 60 60" className="w-full h-full">
          <rect width="60" height="60" fill="#006a4e" />
          <circle cx="27" cy="30" r="14" fill="#f42a41" />
        </svg>
      )}
      {code === 'AFG' && (
        <svg viewBox="0 0 60 60" className="w-full h-full">
          <rect width="20" height="60" fill="#111111" />
          <rect x="20" width="20" height="60" fill="#bf0000" />
          <rect x="40" width="20" height="60" fill="#009900" />
          <circle cx="30" cy="30" r="7" fill="none" stroke="#f5f5f5" strokeWidth="2.5" />
        </svg>
      )}
      {code === 'WI' && (
        <svg viewBox="0 0 60 60" className="w-full h-full">
          <rect width="60" height="60" fill="#7b0030" />
          <circle cx="30" cy="30" r="16" fill="#0096d6" />
          <rect x="27" y="18" width="6" height="24" rx="2" fill="#f5c518" />
          <circle cx="30" cy="18" r="5" fill="#2e7d32" />
        </svg>
      )}
      {!['ENG', 'SA', 'NZ', 'SL', 'BAN', 'AFG', 'WI'].includes(code) && (
        <span className="text-[11px] font-extrabold text-emerald-300">{code}</span>
      )}
    </span>
  );
}
