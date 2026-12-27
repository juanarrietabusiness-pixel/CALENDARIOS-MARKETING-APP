/** Quién firma una página pública de una EMPRESA de la plataforma (0098): su logo y su nombre. La agencia no lleva `firma`. */
export default function PieFirma({ firma, className = "" }) {
  if (!firma?.nombre) return null;
  return (
    <footer className={className} style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 8, padding: "16px 0", textAlign: "center" }}>
      {firma.logo && <img src={firma.logo} alt="" width={28} height={28} style={{ objectFit: "contain" }} />}
      {firma.nombre}
    </footer>
  );
}
