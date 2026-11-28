/**
 * Crisp, transparent-background vector weapon silhouettes matched to each
 * supported 3D weapon model in `src/entities/WeaponModels.js` and `src/data/weapons.js`.
 * Consistent horizontal framing (`viewBox="0 0 96 36"`) ensures legibility on small mobile HUDs.
 */

export const SUPPORTED_WEAPON_ICON_IDS = ['pistol', 'smg', 'shotgun', 'rifle', 'sniper'];

export const WEAPON_ICON_VIEWBOX = '0 0 96 36';

export const WEAPON_ICONS = {
  pistol: `<svg viewBox="0 0 96 36" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
    <g stroke="#090d16" stroke-width="1.35" stroke-linejoin="round" stroke-linecap="round">
      <!-- Grip & magazine floorplate -->
      <path d="M29 18L24.5 31.5H33.5L38 18Z" fill="#27303f"/>
      <path d="M24 31.5H34L33.2 33.8H23.6Z" fill="#64748b"/>
      <path d="M28.5 21.5H34.2L32.8 28.5H27Z" fill="#1e293b" stroke="none"/>
      <!-- Frame & trigger guard -->
      <path d="M29 14.5H65.5L64.5 18.5H45.5L44.2 22.8H35.8L37 18.5H29Z" fill="#1e293b"/>
      <path d="M39.5 18.5L40.5 21" stroke="#94a3b8" stroke-width="1.2"/>
      <!-- Protruding dark barrel -->
      <rect x="65" y="10.2" width="5.5" height="3.8" rx="0.8" fill="#0f172a"/>
      <!-- Machined steel slide -->
      <path d="M27.5 9.2H65.8V14.8H28.5L27.5 12.2Z" fill="#94a3b8"/>
      <path d="M28.2 9.4H65.4V11.2H28.2Z" fill="#cbd5e1" stroke="none"/>
      <!-- Ejection port & slide serrations -->
      <rect x="44" y="9.4" width="8.5" height="2.4" fill="#334155" stroke-width="0.9"/>
      <path d="M30.5 10.6V13.6M32.6 10.6V13.6M34.7 10.6V13.6" stroke="#334155" stroke-width="1.1"/>
      <!-- Rear & red front sights -->
      <rect x="29.5" y="7.1" width="3.2" height="2.1" rx="0.4" fill="#1e293b"/>
      <rect x="61.5" y="7.1" width="3" height="2.1" rx="0.4" fill="#ef4444"/>
    </g>
  </svg>`,

  smg: `<svg viewBox="0 0 96 36" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
    <g stroke="#090d16" stroke-width="1.3" stroke-linejoin="round" stroke-linecap="round">
      <!-- Skeleton folding stock -->
      <path d="M8 12.5L22 13V16L10.5 19.5L8 18Z" fill="#27303f"/>
      <path d="M8 12.5V21.5H11V18.5" fill="#1e293b"/>
      <!-- Curved forward-raked stick magazine -->
      <path d="M44.5 18.5H50.8L54.2 31.8L48.4 33L44.5 18.5Z" fill="#475569"/>
      <path d="M47 21.5L49.8 30.8" stroke="#94a3b8" stroke-width="0.9"/>
      <!-- Rear pistol grip -->
      <path d="M26 18.5H32.2L29.2 29.8H23.4Z" fill="#27303f"/>
      <!-- Vertical foregrip -->
      <path d="M58.5 18.5H63.2L62.2 26.8H57.6Z" fill="#27303f"/>
      <!-- Top rail & red-dot optic -->
      <rect x="28" y="9.8" width="21" height="2.3" fill="#64748b"/>
      <rect x="33.5" y="6.2" width="10.5" height="3.8" rx="0.8" fill="#1e293b"/>
      <circle cx="42" cy="8.1" r="1.2" fill="#ef4444" stroke="none"/>
      <!-- Compact receiver -->
      <rect x="22" y="12" width="33" height="6.8" rx="1.2" fill="#1e293b"/>
      <rect x="24" y="13.2" width="17" height="2" fill="#334155" stroke="none"/>
      <!-- Shroud + suppressor ring + muzzle -->
      <rect x="55" y="12.5" width="16" height="5.4" rx="0.8" fill="#334155"/>
      <rect x="71" y="13.2" width="14" height="4" rx="0.8" fill="#0f172a"/>
      <rect x="77" y="12.6" width="5.5" height="5.2" rx="0.6" fill="#64748b"/>
      <rect x="85" y="13.8" width="4" height="2.8" rx="0.5" fill="#0f172a"/>
    </g>
  </svg>`,

  shotgun: `<svg viewBox="0 0 96 36" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
    <g stroke="#090d16" stroke-width="1.3" stroke-linejoin="round" stroke-linecap="round">
      <!-- Walnut wood buttstock & dark rubber buttpad -->
      <path d="M6.5 14.8L27 14V18.6L9.5 25.5L6.5 24Z" fill="#854d27"/>
      <path d="M9 16L25.5 15.2V16.8L9.5 21.5Z" fill="#a16236" stroke="none"/>
      <path d="M6 14.5H8.8V25.5H6Z" fill="#0f172a"/>
      <!-- Steel receiver & side shell holder -->
      <rect x="26.5" y="12.2" width="23" height="6.8" rx="1.2" fill="#1e293b"/>
      <rect x="31" y="14" width="10.5" height="3.2" rx="0.6" fill="#ef4444"/>
      <path d="M33.6 14.2V17M36.2 14.2V17M38.8 14.2V17" stroke="#7f1d1d" stroke-width="0.9"/>
      <!-- Trigger guard -->
      <path d="M27.5 18.8H35.5L34 22.2H28.8Z" fill="#1e293b"/>
      <!-- Upper barrel & brass front bead -->
      <rect x="49.5" y="12.2" width="39.5" height="3.2" rx="0.6" fill="#475569"/>
      <rect x="50" y="12.5" width="38.5" height="1.1" fill="#94a3b8" stroke="none"/>
      <rect x="85.8" y="10.4" width="2.4" height="1.8" rx="0.4" fill="#f59e0b"/>
      <!-- Under-barrel magazine tube & clamp -->
      <rect x="49.5" y="15.8" width="32" height="2.7" rx="0.6" fill="#0f172a"/>
      <rect x="75.5" y="12" width="3.2" height="6.8" rx="0.5" fill="#64748b"/>
      <!-- Ribbed dark-wood pump forend -->
      <rect x="54.5" y="15.4" width="16.5" height="4.8" rx="1" fill="#5c3419"/>
      <path d="M57.5 16V19.6M60.5 16V19.6M63.5 16V19.6M66.5 16V19.6M69 16V19.6" stroke="#3b1f0e" stroke-width="1"/>
    </g>
  </svg>`,

  rifle: `<svg viewBox="0 0 96 36" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
    <g stroke="#090d16" stroke-width="1.3" stroke-linejoin="round" stroke-linecap="round">
      <!-- Polymer tactical stock -->
      <path d="M6.5 13H24.5V17.4L9 22.8L6.5 21.8Z" fill="#27303f"/>
      <path d="M6.2 12.8H8.6V22.8H6.2Z" fill="#0f172a"/>
      <!-- Pistol grip -->
      <path d="M25.5 18.6H31.5L28 30.2H22.2Z" fill="#27303f"/>
      <!-- Curved brass/tan 5.56 magazine -->
      <path d="M40.5 18.6H47.2L51.5 31.4L44.8 32.8L40.5 18.6Z" fill="#d97706"/>
      <path d="M42.8 21.2L46.4 30.5" stroke="#fbbf24" stroke-width="0.9"/>
      <!-- Top rail & cyan-lens tactical optic -->
      <rect x="26" y="10.2" width="21" height="2" fill="#64748b"/>
      <rect x="31" y="6.6" width="11.5" height="3.8" rx="0.8" fill="#1e293b"/>
      <rect x="40.5" y="7" width="2.2" height="3" fill="#38bdf8" stroke="none"/>
      <!-- Gun-steel receiver & trigger guard -->
      <rect x="24" y="12.2" width="25" height="6.6" rx="1" fill="#334155"/>
      <rect x="25.5" y="13" width="22" height="1.8" fill="#64748b" stroke="none"/>
      <path d="M31 18.8H38L36.8 22H31.6Z" fill="#1e293b"/>
      <!-- Handguard, gas tube & front sight post -->
      <rect x="49" y="12.6" width="21" height="5.4" rx="0.9" fill="#1e293b"/>
      <rect x="51" y="11" width="16.5" height="1.8" fill="#64748b"/>
      <path d="M65.5 12.6L67.2 8.2H69.5L70 12.6Z" fill="#1e293b"/>
      <!-- Barrel & slotted muzzle brake -->
      <rect x="70" y="13.8" width="14.5" height="2.8" fill="#0f172a"/>
      <rect x="84.2" y="13" width="6.2" height="4.4" rx="0.7" fill="#64748b"/>
      <path d="M86.2 13.5V16.8M88.2 13.5V16.8" stroke="#0f172a" stroke-width="1"/>
    </g>
  </svg>`,

  sniper: `<svg viewBox="0 0 96 36" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
    <g stroke="#090d16" stroke-width="1.25" stroke-linejoin="round" stroke-linecap="round">
      <!-- Walnut wood buttstock & wrist -->
      <path d="M4.5 14.4L25 13.8V18.8L7.5 24.4L4.5 23Z" fill="#854d27"/>
      <path d="M7.5 15.6L23.5 14.8V16.8L8 20.6Z" fill="#a16236" stroke="none"/>
      <rect x="4" y="14.2" width="2.4" height="9.8" rx="0.5" fill="#0f172a"/>
      <!-- Box magazine & trigger guard -->
      <rect x="35" y="18.6" width="7.8" height="5.8" rx="0.7" fill="#27303f"/>
      <path d="M25.5 18.6H32.5L31 22H26.5Z" fill="#1e293b"/>
      <!-- Dark receiver & bolt handle -->
      <rect x="24" y="12.6" width="22.5" height="6" rx="0.9" fill="#1e293b"/>
      <path d="M30 14.4L27.5 17" stroke="#94a3b8" stroke-width="1.5"/>
      <!-- Wood forend & angled bipod -->
      <path d="M46.5 14.2H63.5L62.2 18.6H46.5Z" fill="#854d27"/>
      <path d="M59.5 18.4L65 26.8M57.5 18.4L54.2 26.2" stroke="#475569" stroke-width="1.7"/>
      <circle cx="65.2" cy="27.2" r="1.2" fill="#1e293b"/>
      <!-- Long precision barrel & heavy muzzle brake -->
      <rect x="46.5" y="12.5" width="38" height="2.7" fill="#475569"/>
      <rect x="47" y="12.7" width="37" height="0.9" fill="#94a3b8" stroke="none"/>
      <rect x="84.5" y="11.6" width="7.2" height="4.5" rx="0.7" fill="#0f172a"/>
      <path d="M86.6 12.1V15.6M88.8 12.1V15.6" stroke="#64748b" stroke-width="1"/>
      <!-- Scope rings & long telescopic optic with cyan lens -->
      <rect x="30" y="9.8" width="2.6" height="3" fill="#64748b"/>
      <rect x="40" y="9.8" width="2.6" height="3" fill="#64748b"/>
      <path d="M23.5 5.8L27.5 6.4H42L47.5 5.2V10.6L42 9.4H27.5L23.5 10Z" fill="#1e293b"/>
      <rect x="28" y="6.6" width="13.5" height="1.1" fill="#475569" stroke="none"/>
      <rect x="45.6" y="5.6" width="2" height="4.6" fill="#38bdf8" stroke="none"/>
    </g>
  </svg>`,
};

/**
 * Returns the realistic transparent SVG markup for a supported weapon ID,
 * or empty string if the ID is absent or unsupported.
 * @param {string | null | undefined} weaponId
 * @returns {string}
 */
export function getWeaponIconSvg(weaponId) {
  if (!weaponId || typeof weaponId !== 'string') return '';
  return WEAPON_ICONS[weaponId] || '';
}
