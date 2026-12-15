interface Props {
  values: number[];
  width?: number;
  height?: number;
  label?: string;
}

/**
 * 纯 SVG 手绘折线图（无图表库）：网格 + 面积渐变 + 折线 + 数据点。
 */
export default function Sparkline({ values, width = 640, height = 200, label = 'GRS' }: Props) {
  if (!values.length) {
    return (
      <div className="chart-empty">
        暂无 {label} 趋势数据，完成一次研究任务后自动生成
      </div>
    );
  }

  const padX = 34;
  const padTop = 18;
  const padBottom = 26;
  const plotW = width - padX * 2;
  const plotH = height - padTop - padBottom;

  const minRaw = Math.min(...values);
  const maxRaw = Math.max(...values);
  const span = maxRaw - minRaw || 1;
  const min = Math.max(0, minRaw - span * 0.35);
  const max = Math.min(1, maxRaw + span * 0.35) === min ? min + 0.1 : Math.min(1.05, maxRaw + span * 0.35);
  const range = max - min || 1;

  const n = values.length;
  const xOf = (i: number) => (n === 1 ? padX + plotW / 2 : padX + (plotW * i) / (n - 1));
  const yOf = (v: number) => padTop + plotH - ((v - min) / range) * plotH;

  const points = values.map((v, i) => [xOf(i), yOf(v)] as const);
  const linePath = points.map(([x, y], i) => `${i === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`).join(' ');
  const areaPath = `${linePath} L${points[points.length - 1][0].toFixed(1)},${(padTop + plotH).toFixed(1)} L${points[0][0].toFixed(1)},${(padTop + plotH).toFixed(1)} Z`;

  const gridY = [0, 0.25, 0.5, 0.75, 1].map((t) => min + range * t);

  return (
    <svg viewBox={`0 0 ${width} ${height}`} className="sparkline" role="img" aria-label={`${label} 趋势图`}>
      <defs>
        <linearGradient id="spark-fill" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#22d3ee" stopOpacity="0.32" />
          <stop offset="100%" stopColor="#22d3ee" stopOpacity="0.02" />
        </linearGradient>
      </defs>

      {gridY.map((v, i) => {
        const y = yOf(v);
        return (
          <g key={i}>
            <line x1={padX} y1={y} x2={width - padX} y2={y} className="spark-grid" />
            <text x={padX - 8} y={y + 3.5} className="spark-axis" textAnchor="end">
              {v.toFixed(2)}
            </text>
          </g>
        );
      })}

      <path d={areaPath} fill="url(#spark-fill)" />
      <path d={linePath} className="spark-line" />

      {points.map(([x, y], i) => (
        <g key={i}>
          <circle cx={x} cy={y} r="3.4" className="spark-dot" />
          <title>{`${label} #${i + 1}: ${values[i].toFixed(3)}`}</title>
        </g>
      ))}

      {points.map(([x], i) =>
        n <= 12 || i % Math.ceil(n / 8) === 0 ? (
          <text key={`x-${i}`} x={x} y={height - 8} className="spark-axis" textAnchor="middle">
            {i + 1}
          </text>
        ) : null,
      )}
    </svg>
  );
}
