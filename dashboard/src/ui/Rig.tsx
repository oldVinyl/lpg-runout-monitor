import { useId } from 'react'

const BODY = 'M14 92C14 63 36 51 60 47H100C124 51 146 63 146 92V166C146 193 124 207 100 211H60C36 207 14 193 14 166Z'
/** A steel LPG cylinder, 160 by 226. `fill` (0 to 1) cuts it open to show the gas. */
export function Cylinder({ fill }: { fill?: number }) {
  const clip = useId()
  const level = 211 - (fill ?? 0) * 158
  return (
    <g className="cyl">
      <path className="c-foot" d="M40 200H120L117 222Q117 225 114 225H46Q43 225 43 222Z" /><path className="c-slot" d="M56 213H70V219H56ZM90 213H104V219H90Z" />
      <clipPath id={clip}><path d={BODY} /></clipPath>
      <path className="c-body" d={BODY} />
      <g clipPath={`url(#${clip})`}>
        {fill !== undefined && <><rect className="c-gas" x="10" y={level} width="140" height={215 - level} /><ellipse className="c-surface" cx="80" cy={level} rx="66" ry="6" /></>}
        <path className="c-shade" d="M108 40Q128 60 128 92V166Q128 196 104 216H150V40Z" />
        <path className="c-shine" d="M27 94Q27 74 42 65L49 69Q37 78 37 95V158Q37 166 32 166T27 158Z" />
        <path className="c-seam" d="M12 127Q80 139 148 127M12 132Q80 144 148 132" />
      </g>
      <path className="c-edge" d={BODY} />
      <path className="c-brass" d="M73 25H87V48H73ZM87 32H97V40H87Z" /><rect className="c-wheel" x="64" y="17" width="32" height="9" rx="3" />
      <path className="c-collar" fillRule="evenodd" d="M46 50L41 13Q40 5 48 5H112Q120 5 119 13L114 50Q80 57 46 50ZM57 14Q52 14 53 19L56 39Q57 43 61 43H99Q103 43 104 39L107 19Q108 14 103 14Z" />
      {fill === undefined && <g className="c-text"><text x="82" y="102">LPG</text><text x="82" y="118" className="c-small">TW 14.1 kg</text></g>}
    </g>
  )
}

/** The weighing platform, drawn side-on and labelled. */
export const RigDrawing = () => (
  <svg className="rigdraw" viewBox="0 0 520 330" role="img" aria-label="Side view: cylinder on a top board, bar load cell between two boards, wired to an HX711 and an ESP32">
    <g transform="translate(88 1) scale(.93)"><Cylinder /></g>
    <rect className="board" x="56" y="210" width="212" height="16" />
    <rect className="spacer" x="72" y="226" width="34" height="8" />
    <path className="cell" d="M72 234h180v24H72z" />
    <circle className="cellhole" cx="154" cy="246" r="8" /><circle className="cellhole" cx="170" cy="246" r="8" />
    <rect className="spacer" x="218" y="258" width="34" height="8" />
    <rect className="board" x="56" y="266" width="212" height="16" />
    <rect className="footpad" x="66" y="282" width="22" height="13" /><rect className="footpad" x="236" y="282" width="22" height="13" />
    <path className="wire" d="M252 246h44v-54h28" />
    <rect className="pcb" x="324" y="172" width="56" height="40" /><path className="wire" d="M380 192h30" />
    <rect className="pcb alt" x="410" y="160" width="86" height="64" /><rect className="chip" x="424" y="172" width="36" height="40" />
    <path className="wave" d="M470 142q-17-15-34 0M480 130q-27-24-54 0M490 118q-37-33-74 0" />
    <g className="rl">
      <text x="162" y="312" textAnchor="middle">Bar load cell between two boards</text>
      <text x="352" y="232" textAnchor="middle">HX711</text><text x="453" y="244" textAnchor="middle">ESP32</text><text x="453" y="78" textAnchor="middle">Wi-Fi, MQTT</text>
    </g>
  </svg>
)

const Box = ({ x, y, w = 128, title, sub, planned }: { x: number; y: number; w?: number; title: string; sub: string; planned?: boolean }) => (
  <g className={planned ? 'box planned' : 'box'}><rect x={x} y={y} width={w} height="58" /><text x={x + w / 2} y={y + 25} textAnchor="middle" className="bt">{title}</text><text x={x + w / 2} y={y + 43} textAnchor="middle">{sub}</text></g>
)
export const Architecture = () => (
  <div className="scroll">
    <svg className="arch" viewBox="0 0 760 250" role="img" aria-label="The cylinder stands on the load cell, which is wired to the ESP32. The ESP32 sends readings over Wi-Fi to Mosquitto. Mosquitto feeds this dashboard directly today, and will feed the planned Spring Boot backend, which will answer the dashboard's forecast requests.">
      <defs><marker id="arrow" viewBox="0 0 10 10" refX="9.5" refY="5" markerWidth="5" markerHeight="5" orient="auto"><path d="M0 0L10 5L0 10z" fill="currentColor" /></marker></defs>
      <g transform="translate(29 16) scale(.48)"><Cylinder /></g>
      <path className="flow" d="M136 153H188" /><path className="flow" d="M316 153H368" />
      <path className="flow" d="M496 153H522V99H548" /><path className="flow dashed" d="M522 153V207H548" /><path className="flow dashed" d="M650 178V128" />
      <Box x={8} y={124} title="Load cell" sub="and HX711" /><Box x={188} y={124} title="ESP32" sub="filter, buffer" /><Box x={368} y={124} title="Mosquitto" sub="MQTT broker" />
      <Box x={548} y={70} w={204} title="This dashboard" sub="estimate, forecast, order" /><Box x={548} y={178} w={204} title="Backend, planned" sub="Spring Boot, PostgreSQL" planned />
      <text x="162" y="143" textAnchor="middle">wire</text><text x="342" y="143" textAnchor="middle">Wi-Fi</text><text x="660" y="158">forecasts</text>
    </svg>
  </div>
)
