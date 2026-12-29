/** The weighing platform, drawn side-on and labelled. */
export const RigDrawing = () => (
  <svg className="rigdraw" viewBox="0 0 520 330" role="img" aria-label="Side view: cylinder on a top board, bar load cell between two boards, wired to an HX711 and an ESP32">
    <g className="cyl">
      <path className="c-body" d="M96 92q0-34 34-40h64q34 6 34 40v96q0 22-20 22h-92q-20 0-20-22z" />
      <path className="c-shade" d="M196 52q32 6 32 40v96q0 22-20 22h-22q18-6 18-30V90q0-26-8-38z" />
      <path className="c-collar" d="M130 52V26q0-8 8-8h48q8 0 8 8v26h-12V34h-40v18z" />
      <rect className="c-valve" x="154" y="30" width="16" height="22" />
    </g>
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
      <text x="162" y="136" textAnchor="middle" className="on">Cylinder</text>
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
    <svg className="arch" viewBox="0 0 760 236" role="img" aria-label="Load cell to ESP32 to Mosquitto. Mosquitto feeds this dashboard directly today, and the planned Spring Boot backend with PostgreSQL.">
      <defs><marker id="arrow" viewBox="0 0 10 10" refX="7" refY="5" markerWidth="5" markerHeight="5" orient="auto"><path d="M0 0L10 5L0 10z" fill="context-stroke" /></marker></defs>
      <path className="flow" d="M136 88h34" /><path className="flow" d="M304 88h34" /><path className="flow" d="M472 76L518 48" /><path className="flow" d="M472 100L518 172" /><path className="flow dashed" d="M580 150v-71" />
      <Box x={8} y={59} title="Load cell" sub="and HX711" /><Box x={176} y={59} title="ESP32" sub="filter, buffer" /><Box x={344} y={59} title="Mosquitto" sub="MQTT broker" />
      <Box x={524} y={15} w={228} title="This dashboard" sub="estimate, forecast, order" /><Box x={524} y={150} w={228} title="Backend, planned" sub="Spring Boot, PostgreSQL" planned />
      <text x="596" y="116">forecast API</text>
    </svg>
  </div>
)
