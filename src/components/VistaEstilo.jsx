// ============================================================
// Cómo se ve un estilo de fábrica, dibujado con los colores de la marca (SVG: sin descargar nada). `dibujo` sale de
// src/lib/estilosFabrica.js. Es una maqueta de la retícula, no una pieza real: por eso lleva barras y no texto inventado.
// ============================================================

const claro = (hex) => {
  const n = parseInt(String(hex).slice(1), 16);
  return (0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) > 150;
};
const Barra = ({ x, y, w, h = 6, c, o = 1 }) => <rect x={x} y={y} width={w} height={h} rx={Math.min(h / 2, 3)} fill={c} opacity={o} />;

/** `vertical`: 9:16 (historia o video); si no, 4:5. */
export default function VistaEstilo({ dibujo, colores, vertical = false }) {
  const [p, s, a] = colores;
  const W = 100;
  const H = vertical ? 178 : 125;
  const papel = "#F7F5F0";
  const sobre = claro(p) ? "#14181F" : "#FFFFFF";
  const m = H / 2;
  const D = {
    producto: () => (
      <>
        <rect width={W} height={H} fill={papel} /><circle cx="50" cy={m - 14} r="34" fill={p} opacity=".16" />
        <rect x="34" y={m - 42} width="32" height="54" rx="6" fill={p} /><rect x="40" y={m - 26} width="20" height="16" rx="2" fill="#fff" opacity=".85" />
        <Barra x={10} y={H - 34} w={58} h={8} c={s} /><Barra x={10} y={H - 22} w={40} c={s} o={0.5} /><rect x="70" y={H - 34} width="22" height="16" rx="4" fill={a} />
      </>
    ),
    oferta: () => (
      <>
        <rect width={W} height={H} fill={p} /><Barra x={10} y={16} w={46} h={7} c={sobre} />
        <text x="50" y={m + 14} textAnchor="middle" fontSize="46" fontWeight="800" fill={a} fontFamily="inherit">%</text>
        <Barra x={24} y={m + 28} w={52} c={sobre} o={0.8} /><rect x="22" y={H - 28} width="56" height="14" rx="7" fill={sobre} /><Barra x={34} y={H - 23} w={32} h={4} c={p} />
      </>
    ),
    editorial: () => (
      <>
        <rect width={W} height={H} fill={s} /><circle cx="50" cy={m - 22} r="15" fill="#fff" opacity=".85" /><path d={`M18 ${m + 34}c0-26 14-38 32-38s32 12 32 38z`} fill={p} />
        <rect y={H - 36} width={W} height="36" fill={papel} /><Barra x={10} y={H - 26} w={66} h={7} c={s} /><Barra x={10} y={H - 14} w={40} h={4} c={p} />
      </>
    ),
    lista: () => (
      <>
        <rect width={W} height={H} fill={papel} /><Barra x={10} y={14} w={72} h={9} c={p} /><Barra x={10} y={27} w={48} h={9} c={p} />
        {[0, 1, 2, 3].map((i) => <g key={i}><circle cx="16" cy={52 + i * 17} r="6" fill={a} /><Barra x={28} y={49 + i * 17} w={58 - (i % 2) * 14} c={s} /></g>)}
      </>
    ),
    cita: () => (
      <>
        <rect width={W} height={H} fill={papel} /><text x="8" y="46" fontSize="52" fontWeight="800" fill={a} fontFamily="Georgia, serif">“</text>
        <Barra x={12} y={m - 10} w={76} h={8} c={s} /><Barra x={12} y={m + 4} w={66} h={8} c={s} /><Barra x={12} y={m + 18} w={44} h={8} c={s} />
        <circle cx="20" cy={H - 20} r="8" fill={p} /><Barra x={33} y={H - 23} w={32} c={s} o={0.6} />
      </>
    ),
    pasos: () => (
      <>
        <rect width={W} height={H} fill={papel} /><rect width="62" height={H} fill={p} /><rect x="66" y="0" width="34" height={H} fill={p} opacity=".25" />
        <text x="10" y="48" fontSize="44" fontWeight="800" fill={a} fontFamily="inherit">1</text><Barra x={10} y={62} w={44} h={7} c={sobre} /><Barra x={10} y={74} w={32} c={sobre} o={0.7} />
        <text x="72" y="48" fontSize="30" fontWeight="800" fill={s} fontFamily="inherit">2</text><path d={`M36 ${H - 24}h42m-8-7 8 7-8 7`} stroke={a} strokeWidth="4" fill="none" strokeLinecap="round" strokeLinejoin="round" />
      </>
    ),
    errores: () => (
      <>
        <rect width={W} height={m} fill={s} /><rect y={m} width={W} height={m} fill={papel} />
        <path d={`M14 ${m / 2 - 8}l16 16m0-16-16 16`} stroke={a} strokeWidth="5" strokeLinecap="round" /><Barra x={42} y={m / 2 - 8} w={46} h={7} c="#fff" /><Barra x={42} y={m / 2 + 4} w={30} c="#fff" o={0.6} />
        <path d={`M13 ${m * 1.5}l7 8 12-16`} stroke={p} strokeWidth="5" fill="none" strokeLinecap="round" strokeLinejoin="round" /><Barra x={42} y={m * 1.5 - 8} w={46} h={7} c={s} /><Barra x={42} y={m * 1.5 + 4} w={34} c={s} o={0.6} />
      </>
    ),
    comparar: () => (
      <>
        <rect width="50" height={H} fill={s} /><rect x="50" width="50" height={H} fill={p} />
        <rect x="13" y={m - 26} width="24" height="42" rx="5" fill="#fff" opacity=".55" /><rect x="63" y={m - 26} width="24" height="42" rx="5" fill="#fff" />
        <circle cx="50" cy={m - 4} r="12" fill={a} /><Barra x={44} y={m - 6} w={12} h={4} c="#14181F" /><Barra x={11} y={H - 24} w={28} c="#fff" o={0.8} /><Barra x={61} y={H - 24} w={28} c={sobre} />
      </>
    ),
    rejilla: () => (
      <>
        <rect width={W} height={H} fill={papel} /><Barra x={10} y={12} w={60} h={8} c={s} />
        {[0, 1, 2, 3].map((i) => <rect key={i} x={10 + (i % 2) * 42} y={30 + Math.floor(i / 2) * 36} width="38" height="32" rx="6" fill={[p, s, a, p][i]} opacity={i === 3 ? 0.5 : 0.95} />)}
        <Barra x={10} y={H - 16} w={44} c={s} o={0.6} />
      </>
    ),
    aviso: () => (
      <>
        <rect width={W} height={H} fill={p} /><circle cx="50" cy={m - 34} r="13" fill={a} /><path d={`M50 ${m - 41}v8l5 4`} stroke="#14181F" strokeWidth="2.5" fill="none" strokeLinecap="round" />
        <Barra x={16} y={m - 8} w={68} h={9} c={sobre} /><Barra x={24} y={m + 6} w={52} h={9} c={sobre} /><rect x="28" y={m + 28} width="44" height="14" rx="7" fill={a} />
      </>
    ),
    pregunta: () => (
      <>
        <rect width={W} height={H} fill={s} /><rect x="12" y={m - 44} width="76" height="36" rx="10" fill="#fff" /><path d={`M26 ${m - 9}l2 12 10-12z`} fill="#fff" />
        <Barra x={20} y={m - 34} w={56} h={6} c={s} /><Barra x={20} y={m - 23} w={36} h={6} c={s} o={0.6} />
        <rect x="12" y={m + 16} width="36" height="18" rx="9" fill={p} /><rect x="52" y={m + 16} width="36" height="18" rx="9" fill={a} />
      </>
    ),
    cinetico: () => (
      <>
        <rect width={W} height={H} fill={p} /><Barra x={10} y={m - 30} w={34} h={8} c={sobre} o={0.45} /><Barra x={10} y={m - 14} w={80} h={20} c={a} /><Barra x={10} y={m + 13} w={56} h={10} c={sobre} />
        {[0, 1, 2, 3, 4, 5, 6].map((i) => <Barra key={i} x={26 + i * 7} y={H - 26 - [4, 9, 6, 12, 7, 10, 4][i] / 2} w={3} h={[4, 9, 6, 12, 7, 10, 4][i]} c={sobre} />)}
      </>
    ),
    persona: () => (
      <>
        <rect width={W} height={H} fill={papel} /><rect width={W} height={H} fill={p} opacity=".14" /><circle cx="50" cy={m - 30} r="17" fill={s} /><path d={`M14 ${H}c0-52 14-72 36-72s36 20 36 72z`} fill={p} />
        <rect x="64" y={m - 8} width="16" height="26" rx="4" fill={a} /><rect x="14" y={H - 44} width="72" height="14" rx="4" fill="#14181F" /><Barra x={22} y={H - 39} w={56} h={4} c="#fff" />
      </>
    ),
  };
  return (
    <svg viewBox={`0 0 ${W} ${H}`} aria-hidden="true" className="vista-estilo">
      {(D[dibujo] ?? D.producto)()}
    </svg>
  );
}
