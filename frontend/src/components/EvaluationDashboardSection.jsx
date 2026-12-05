import React, { useState, useEffect, useMemo } from 'react';
import {
  Play,
  Download,
  BarChart3,
  RefreshCw,
  ArrowUpDown,
  Trophy,
  SlidersHorizontal,
  Eye,
  Sparkles
} from 'lucide-react';
import { api } from '../services/api';

const MODEL_COLORS = {
  bow: '#64748b',
  f: '#f59e0b',
  tf: '#2563eb',
  tfidf: '#059669'
};

const MODEL_NAMES = {
  bow: 'BoW',
  f: 'Frequency (F)',
  tf: 'Normalized TF',
  tfidf: 'TF-IDF'
};

const MATCH_COLORS = {
  cosine: '#059669',
  dice: '#2563eb',
  jaccard: '#7c3aed',
  dot: '#f59e0b',
  euclidean: '#dc2626'
};

const MATCH_NAMES = {
  cosine: 'Cosine',
  dice: 'Dice',
  jaccard: 'Jaccard',
  dot: 'Dot Product',
  euclidean: 'Euclidean'
};

function InteractiveLineChartSVG({
  title,
  subtitle,
  xLabel,
  yLabel,
  series,
  xTicks,
  maxX = 1.0,
  stepX = 0.1,
  formatX = (v) => v.toFixed(1),
  externalX = null,
  onSelectX = null
}) {
  const [hiddenKeys, setHiddenKeys] = useState({});
  const [hoverIdx, setHoverIdx] = useState(null);

  const width = 500;
  const height = 255;
  const padL = 48;
  const padR = 18;
  const padT = 18;
  const padB = 36;
  const plotW = width - padL - padR;
  const plotH = height - padT - padB;

  const toX = (val) => padL + (val / maxX) * plotW;
  const toY = (val) => padT + (1 - Math.max(0, Math.min(1, val))) * plotH;

  const visibleSeries = series.filter((s) => !hiddenKeys[s.key]);
  const pointCount = series[0]?.points?.length || 0;

  const activeIdx = useMemo(() => {
    if (hoverIdx !== null) return hoverIdx;
    if (externalX !== null && pointCount > 0) {
      const idx = series[0].points.findIndex((pt) => Math.abs(pt.x - externalX) < stepX * 0.51);
      return idx >= 0 ? idx : null;
    }
    return null;
  }, [hoverIdx, externalX, pointCount, series, stepX]);

  const toggleSeries = (key) => {
    setHiddenKeys((prev) => {
      const visibleCount = series.filter((s) => !prev[s.key]).length;
      if (!prev[key] && visibleCount <= 1) return prev; // keep at least 1 visible
      return { ...prev, [key]: !prev[key] };
    });
  };

  const handleMouseMove = (e) => {
    if (pointCount === 0) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const svgX = ((e.clientX - rect.left) / rect.width) * width;
    const relX = Math.max(0, Math.min(1, (svgX - padL) / plotW)) * maxX;

    let bestIdx = 0;
    let bestDist = Infinity;
    series[0].points.forEach((pt, i) => {
      const d = Math.abs(pt.x - relX);
      if (d < bestDist) {
        bestDist = d;
        bestIdx = i;
      }
    });
    setHoverIdx(bestIdx);
    if (onSelectX) onSelectX(series[0].points[bestIdx].x);
  };

  const activePointX =
    activeIdx !== null && series[0]?.points?.[activeIdx] ? series[0].points[activeIdx].x : null;
  const crosshairPx = activePointX !== null ? toX(activePointX) : null;
  const tooltipLeft = activePointX !== null && activePointX > maxX * 0.56;

  return (
    <div className="bg-zinc-50/70 border border-zinc-200/90 rounded-xl p-4 flex flex-col gap-2.5">
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2">
        <div>
          <h4 className="text-xs font-bold text-zinc-900">{title}</h4>
          {subtitle && <p className="text-[10.5px] text-zinc-500">{subtitle}</p>}
        </div>

        {/* Clickable Legend Pills */}
        <div className="flex flex-wrap items-center gap-1.5">
          {series.map((s) => {
            const isHidden = Boolean(hiddenKeys[s.key]);
            return (
              <button
                key={s.key}
                type="button"
                onClick={() => toggleSeries(s.key)}
                title={isHidden ? `Show ${s.name}` : `Hide ${s.name}`}
                className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[10px] font-semibold border transition-all cursor-pointer ${
                  isHidden
                    ? 'bg-zinc-100 border-zinc-200 text-zinc-400 line-through opacity-60'
                    : 'bg-white border-zinc-200 text-zinc-800 hover:border-zinc-400'
                }`}
              >
                <span
                  className="w-2 h-2 rounded-full shrink-0"
                  style={{ backgroundColor: isHidden ? '#cbd5e1' : s.color }}
                />
                {s.name}
              </button>
            );
          })}
        </div>
      </div>

      <div className="relative">
        <svg
          viewBox={`0 0 ${width} ${height}`}
          onMouseMove={handleMouseMove}
          onMouseLeave={() => setHoverIdx(null)}
          className="w-full h-auto bg-white rounded-lg border border-zinc-200/80 cursor-crosshair select-none"
        >
          {[0, 0.25, 0.5, 0.75, 1.0].map((yVal) => {
            const y = toY(yVal);
            return (
              <g key={yVal}>
                <line x1={padL} y1={y} x2={width - padR} y2={y} stroke="#f1f5f9" strokeWidth="1" />
                <text x={padL - 7} y={y + 3} textAnchor="end" fontSize="9.5" fill="#64748b">
                  {yVal.toFixed(2)}
                </text>
              </g>
            );
          })}

          {xTicks.map((tick) => {
            const x = toX(tick.val);
            return (
              <g key={tick.label}>
                <line x1={x} y1={padT} x2={x} y2={height - padB} stroke="#f8fafc" strokeWidth="1" />
                <text x={x} y={height - padB + 14} textAnchor="middle" fontSize="9.5" fill="#64748b">
                  {tick.label}
                </text>
              </g>
            );
          })}

          <line x1={padL} y1={padT} x2={padL} y2={height - padB} stroke="#cbd5e1" strokeWidth="1.2" />
          <line x1={padL} y1={height - padB} x2={width - padR} y2={height - padB} stroke="#cbd5e1" strokeWidth="1.2" />

          <text x={padL + plotW / 2} y={height - 5} textAnchor="middle" fontSize="9.5" fill="#475569">
            {xLabel}
          </text>
          <text
            x={13}
            y={padT + plotH / 2}
            textAnchor="middle"
            fontSize="9.5"
            fill="#475569"
            transform={`rotate(-90 13 ${padT + plotH / 2})`}
          >
            {yLabel}
          </text>

          {/* Vertical Crosshair */}
          {crosshairPx !== null && (
            <line
              x1={crosshairPx}
              y1={padT}
              x2={crosshairPx}
              y2={height - padB}
              stroke="#0f172a"
              strokeWidth="1"
              strokeDasharray="3 3"
              opacity="0.45"
            />
          )}

          {/* Lines & Points */}
          {visibleSeries.map((s) => {
            const pts = s.points.map((pt) => `${toX(pt.x).toFixed(1)},${toY(pt.y).toFixed(1)}`).join(' ');
            const activePt = activeIdx !== null ? s.points[activeIdx] : null;
            return (
              <g key={s.key}>
                <polyline
                  fill="none"
                  stroke={s.color}
                  strokeWidth="2.2"
                  strokeDasharray={s.dash || undefined}
                  points={pts}
                />
                {s.showDots &&
                  s.points.map((pt, idx) => (
                    <circle
                      key={idx}
                      cx={toX(pt.x)}
                      cy={toY(pt.y)}
                      r={activeIdx === idx ? 4.4 : 2.5}
                      fill={s.color}
                      stroke="#ffffff"
                      strokeWidth={activeIdx === idx ? 1.4 : 0}
                    />
                  ))}
                {!s.showDots && activePt && (
                  <circle
                    cx={toX(activePt.x)}
                    cy={toY(activePt.y)}
                    r="4.5"
                    fill={s.color}
                    stroke="#ffffff"
                    strokeWidth="1.5"
                  />
                )}
              </g>
            );
          })}
        </svg>

        {/* Floating Tooltip */}
        {activeIdx !== null && activePointX !== null && (
          <div
            className={`pointer-events-none absolute top-3 z-10 bg-zinc-950/92 text-white rounded-lg px-3 py-2 shadow-lg border border-zinc-800 text-[11px] min-w-[145px] ${
              tooltipLeft ? 'left-14' : 'right-5'
            }`}
          >
            <div className="font-mono font-bold text-zinc-200 border-b border-zinc-800 pb-1 mb-1">
              {xLabel}: {formatX(activePointX)}
            </div>
            <div className="space-y-0.5">
              {visibleSeries.map((s) => {
                const pt = s.points[activeIdx];
                return (
                  <div key={s.key} className="flex items-center justify-between gap-3">
                    <span className="inline-flex items-center gap-1.5 text-zinc-300">
                      <span className="w-2 h-2 rounded-full" style={{ backgroundColor: s.color }} />
                      {s.name}
                    </span>
                    <span className="font-mono font-bold tabular-nums">
                      {pt ? pt.y.toFixed(4) : '—'}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

function InteractiveGroupedBarChartSVG({
  title,
  subtitle,
  queries,
  configs,
  selectedTopic,
  onSelectTopic
}) {
  const [hoverQid, setHoverQid] = useState(null);
  const [hiddenModels, setHiddenModels] = useState({});

  const width = 500;
  const height = 255;
  const padL = 44;
  const padR = 14;
  const padT = 18;
  const padB = 42;
  const plotW = width - padL - padR;
  const plotH = height - padT - padB;

  const allModels = ['bow', 'f', 'tf', 'tfidf'];
  const visibleModels = allModels.filter((m) => !hiddenModels[m]);
  const groupW = plotW / Math.max(queries.length, 1);
  const barW = Math.max(4, (groupW - 8) / Math.max(visibleModels.length, 1));

  const toggleModel = (m) => {
    setHiddenModels((prev) => {
      const vis = allModels.filter((x) => !prev[x]).length;
      if (!prev[m] && vis <= 1) return prev;
      return { ...prev, [m]: !prev[m] };
    });
  };

  const activeQid = hoverQid || selectedTopic;
  const hoverIdx = activeQid ? queries.indexOf(activeQid) : -1;
  const tooltipLeft = hoverIdx >= Math.floor(queries.length / 2);

  return (
    <div className="bg-zinc-50/70 border border-zinc-200/90 rounded-xl p-4 flex flex-col gap-2.5">
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2">
        <div>
          <h4 className="text-xs font-bold text-zinc-900">{title}</h4>
          {subtitle && <p className="text-[10.5px] text-zinc-500">{subtitle}</p>}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {allModels.map((m) => {
            const isHidden = Boolean(hiddenModels[m]);
            return (
              <button
                key={m}
                type="button"
                onClick={() => toggleModel(m)}
                className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[10px] font-semibold border cursor-pointer ${
                  isHidden
                    ? 'bg-zinc-100 border-zinc-200 text-zinc-400 line-through opacity-60'
                    : 'bg-white border-zinc-200 text-zinc-800 hover:border-zinc-400'
                }`}
              >
                <span
                  className="w-2 h-2 rounded-xs"
                  style={{ backgroundColor: isHidden ? '#cbd5e1' : MODEL_COLORS[m] }}
                />
                {MODEL_NAMES[m]}
              </button>
            );
          })}
        </div>
      </div>

      <div className="relative">
        <svg
          viewBox={`0 0 ${width} ${height}`}
          onMouseLeave={() => setHoverQid(null)}
          className="w-full h-auto bg-white rounded-lg border border-zinc-200/80 select-none"
        >
          {[0, 0.25, 0.5, 0.75, 1.0].map((v) => {
            const y = padT + (1 - v) * plotH;
            return (
              <g key={v}>
                <line x1={padL} y1={y} x2={width - padR} y2={y} stroke="#f1f5f9" strokeWidth="1" />
                <text x={padL - 6} y={y + 3} textAnchor="end" fontSize="9.5" fill="#64748b">
                  {v.toFixed(2)}
                </text>
              </g>
            );
          })}

          {queries.map((qid, qIdx) => {
            const gx = padL + qIdx * groupW + 4;
            const isHovered = hoverQid === qid;
            const isSelected = selectedTopic === qid;
            return (
              <g
                key={qid}
                onMouseEnter={() => setHoverQid(qid)}
                onClick={() => onSelectTopic?.(selectedTopic === qid ? null : qid)}
                className="cursor-pointer"
              >
                <rect
                  x={gx - 2}
                  y={padT}
                  width={groupW - 2}
                  height={plotH}
                  rx="4"
                  fill={isSelected ? '#ecfdf5' : isHovered ? '#f1f5f9' : 'transparent'}
                />

                {visibleModels.map((m, mIdx) => {
                  const cfg = configs.find((c) => c.model === m);
                  const ap = cfg?.per_query?.[qid]?.ap || 0;
                  const bh = ap * plotH;
                  const bx = gx + mIdx * barW;
                  const by = padT + plotH - bh;
                  return (
                    <rect
                      key={m}
                      x={bx}
                      y={by}
                      width={Math.max(2, barW - 1.5)}
                      height={bh}
                      fill={MODEL_COLORS[m]}
                      opacity={activeQid && activeQid !== qid ? 0.55 : 1}
                      rx="1.5"
                    />
                  );
                })}
                <text
                  x={gx + (visibleModels.length * barW) / 2}
                  y={height - padB + 14}
                  textAnchor="middle"
                  fontSize="8.5"
                  fontWeight={isSelected || isHovered ? 'bold' : 'normal'}
                  fill={isSelected ? '#047857' : '#475569'}
                >
                  {qid}
                </text>
              </g>
            );
          })}

          <line x1={padL} y1={padT} x2={padL} y2={height - padB} stroke="#cbd5e1" strokeWidth="1.2" />
          <line x1={padL} y1={height - padB} x2={width - padR} y2={height - padB} stroke="#cbd5e1" strokeWidth="1.2" />
        </svg>

        {hoverQid && (
          <div
            className={`pointer-events-none absolute top-3 z-10 bg-zinc-950/92 text-white rounded-lg px-3 py-2 shadow-lg border border-zinc-800 text-[11px] min-w-[155px] ${
              tooltipLeft ? 'left-14' : 'right-5'
            }`}
          >
            <div className="font-mono font-bold text-emerald-300 border-b border-zinc-800 pb-1 mb-1">
              Topic: {hoverQid} (click to filter)
            </div>
            {visibleModels.map((m) => {
              const cfg = configs.find((c) => c.model === m);
              const qm = cfg?.per_query?.[hoverQid];
              return (
                <div key={m} className="flex items-center justify-between gap-3">
                  <span className="inline-flex items-center gap-1.5 text-zinc-300">
                    <span className="w-2 h-2 rounded-xs" style={{ backgroundColor: MODEL_COLORS[m] }} />
                    {MODEL_NAMES[m]}
                  </span>
                  <span className="font-mono font-bold tabular-nums">
                    {qm ? `${qm.ap.toFixed(4)} (P@10 ${(qm.p_at_10 * 100).toFixed(0)}%)` : '—'}
                  </span>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}

export default function EvaluationDashboardSection({ onNotify }) {
  const [summary, setSummary] = useState(null);
  const [queryForm, setQueryForm] = useState('q_desc');
  const [running, setRunning] = useState(false);

  // Interactive dashboard controls
  const [activeMatching, setActiveMatching] = useState('cosine');
  const [activeModelForMatchChart, setActiveModelForMatchChart] = useState('tfidf');
  const [pkCutoff, setPkCutoff] = useState(10);
  const [modelFilter, setModelFilter] = useState('all');
  const [sortBy, setSortBy] = useState('map');
  const [sortDir, setSortDir] = useState('desc');
  const [selectedConfigId, setSelectedConfigId] = useState('q_desc_tfidf_cosine');
  const [selectedTopic, setSelectedTopic] = useState(null);

  useEffect(() => {
    let cancelled = false;
    api.getEvalSummary()
      .then((data) => {
        if (!cancelled && data.has_summary) {
          setSummary(data);
        }
      })
      .catch((err) => console.warn('Could not load evaluation summary:', err));
    return () => {
      cancelled = true;
    };
  }, []);

  const handleRunEval = async () => {
    setRunning(true);
    try {
      const data = await api.runEvaluation();
      setSummary(data);
      onNotify?.(
        'success',
        'Evaluation Complete',
        `Evaluated ${data.ranked_configs.length} ranked and ${data.boolean_configs.length} boolean configurations.`
      );
    } catch (err) {
      onNotify?.('error', 'Evaluation Failed', err.message || 'Could not execute evaluation.');
    } finally {
      setRunning(false);
    }
  };

  const handleExport = async (fmt) => {
    try {
      const file = await api.exportEvalFile(fmt);
      onNotify?.('success', 'Export Downloaded', `Saved ${file}.`);
    } catch (err) {
      onNotify?.('error', 'Export Failed', err.message);
    }
  };

  const rankedAllForm = useMemo(
    () => summary?.ranked_configs?.filter((c) => c.query_form === queryForm) || [],
    [summary, queryForm]
  );

  const booleans = useMemo(
    () => summary?.boolean_configs?.filter((c) => c.query_form === queryForm) || [],
    [summary, queryForm]
  );

  const queryIds = useMemo(() => (summary?.queries || []).map((q) => q.qid), [summary]);

  // Best configuration KPI
  const bestConfig = useMemo(() => {
    if (!rankedAllForm.length) return null;
    return [...rankedAllForm].sort((a, b) => b.macro.map - a.macro.map)[0];
  }, [rankedAllForm]);

  // Q-nom vs Q-desc gain on TF-IDF Cosine
  const qFormGain = useMemo(() => {
    if (!summary?.ranked_configs) return null;
    const nom = summary.ranked_configs.find((c) => c.id === 'q_nom_tfidf_cosine')?.macro?.map;
    const desc = summary.ranked_configs.find((c) => c.id === 'q_desc_tfidf_cosine')?.macro?.map;
    if (!nom || !desc) return null;
    return (((desc - nom) / nom) * 100).toFixed(1);
  }, [summary]);

  // Chart data slices controlled by dropdowns
  const modelsForChart = useMemo(
    () =>
      ['bow', 'f', 'tf', 'tfidf']
        .map((m) => rankedAllForm.find((c) => c.model === m && c.matching === activeMatching))
        .filter(Boolean),
    [rankedAllForm, activeMatching]
  );

  const matchingsForChart = useMemo(
    () =>
      ['cosine', 'dice', 'jaccard', 'dot', 'euclidean']
        .map((match) =>
          rankedAllForm.find((c) => c.model === activeModelForMatchChart && c.matching === match)
        )
        .filter(Boolean),
    [rankedAllForm, activeModelForMatchChart]
  );

  // Filtered & sorted summary table
  const sortedRanked = useMemo(() => {
    const filtered =
      modelFilter === 'all'
        ? rankedAllForm
        : rankedAllForm.filter((c) => c.model === modelFilter);

    return [...filtered].sort((a, b) => {
      let va;
      let vb;
      if (sortBy === 'model' || sortBy === 'matching') {
        va = a[sortBy];
        vb = b[sortBy];
        return sortDir === 'asc' ? va.localeCompare(vb) : vb.localeCompare(va);
      }
      va = a.macro[sortBy] ?? 0;
      vb = b.macro[sortBy] ?? 0;
      return sortDir === 'asc' ? va - vb : vb - va;
    });
  }, [rankedAllForm, modelFilter, sortBy, sortDir]);

  const activeDrillConfig = useMemo(() => {
    const exact = rankedAllForm.find((c) => c.id === selectedConfigId);
    if (exact) return exact;
    return rankedAllForm.find((c) => c.model === 'tfidf' && c.matching === activeMatching) || rankedAllForm[0];
  }, [rankedAllForm, selectedConfigId, activeMatching]);

  const handleSort = (col) => {
    if (sortBy === col) {
      setSortDir((prev) => (prev === 'desc' ? 'asc' : 'desc'));
    } else {
      setSortBy(col);
      setSortDir(col === 'model' || col === 'matching' ? 'asc' : 'desc');
    }
  };

  const recallTicks = [0, 0.2, 0.4, 0.6, 0.8, 1.0].map((v) => ({ val: v, label: v.toFixed(1) }));
  const pkTicks = [1, 10, 20, 30, 40, 50].map((k) => ({ val: k, label: `${k}` }));

  return (
    <div className="bg-white rounded-2xl border border-zinc-200/90 shadow-2xs p-5 sm:p-6">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 pb-4 border-b border-zinc-100">
        <div>
          <div className="flex items-center gap-2">
            <span className="px-2 py-0.5 rounded-md bg-zinc-900 text-white font-mono text-[11px] font-bold">
              07
            </span>
            <h2 className="text-base sm:text-lg font-bold text-zinc-950 tracking-tight">
              Interactive Evaluation Dashboard (BoW, F, TF, TF-IDF)
            </h2>
          </div>
          <p className="text-xs text-zinc-500 mt-1">
            Hover charts for live crosshairs &amp; tooltips, click legends to toggle series, or click any row/topic to inspect per-query metrics
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex bg-zinc-100 p-0.5 rounded-lg border border-zinc-200">
            {[
              { id: 'q_desc', label: 'Q-desc (Descriptive)' },
              { id: 'q_nom', label: 'Q-nom (Class Name)' }
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  setQueryForm(tab.id);
                  setSelectedConfigId((prev) => prev.replace(/^q_(desc|nom)_/, `${tab.id}_`));
                }}
                className={`px-3 py-1 rounded-md text-xs font-semibold cursor-pointer ${
                  queryForm === tab.id ? 'bg-white text-zinc-900 shadow-2xs' : 'text-zinc-500'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={handleRunEval}
            disabled={running}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-zinc-900 hover:bg-zinc-800 text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
          >
            {running ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <Play className="w-3.5 h-3.5" />}
            {running ? 'Running...' : 'Re-Run Evaluation'}
          </button>

          {summary && (
            <>
              <button
                type="button"
                onClick={() => handleExport('csv')}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-zinc-200 hover:bg-zinc-50 text-xs font-semibold text-zinc-700 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" /> CSV
              </button>
              <button
                type="button"
                onClick={() => handleExport('json')}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-zinc-200 hover:bg-zinc-50 text-xs font-semibold text-zinc-700 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" /> JSON
              </button>
            </>
          )}
        </div>
      </div>

      {!summary ? (
        <div className="py-12 text-center text-zinc-500 text-sm">
          <BarChart3 className="w-8 h-8 mx-auto mb-2 text-zinc-300" />
          No evaluation summary loaded yet. Click <strong>Re-Run Evaluation</strong> above.
        </div>
      ) : (
        <div className="mt-5 space-y-6">
          {/* Interactive KPI & Graph Filter Controls */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="p-3.5 rounded-xl bg-emerald-50/70 border border-emerald-200">
              <div className="text-[10.5px] font-bold uppercase text-emerald-700 flex items-center gap-1">
                <Trophy className="w-3.5 h-3.5" /> Best Config ({queryForm})
              </div>
              <div className="text-sm font-bold text-zinc-950 mt-1">
                {bestConfig ? `${bestConfig.model.toUpperCase()} + ${MATCH_NAMES[bestConfig.matching]}` : '—'}
              </div>
              <div className="text-xs font-mono text-emerald-800 mt-0.5">
                MAP: {bestConfig?.macro?.map.toFixed(4)} • P@10: {bestConfig?.macro?.p_at_10.toFixed(4)}
              </div>
            </div>

            <div className="p-3.5 rounded-xl bg-zinc-50 border border-zinc-200">
              <div className="text-[10.5px] font-bold uppercase text-zinc-500 flex items-center gap-1">
                <Sparkles className="w-3.5 h-3.5 text-blue-600" /> Q-desc vs Q-nom Gain
              </div>
              <div className="text-sm font-bold text-zinc-950 mt-1">
                {qFormGain ? `+${qFormGain}% MAP` : '—'}
              </div>
              <div className="text-xs text-zinc-600 mt-0.5">
                {summary.num_documents} docs • {summary.vocabulary_size.toLocaleString()} terms
              </div>
            </div>

            <div className="p-3.5 rounded-xl bg-zinc-50 border border-zinc-200">
              <label className="text-[10.5px] font-bold uppercase text-zinc-500 flex items-center gap-1 mb-1.5">
                <SlidersHorizontal className="w-3.5 h-3.5" /> Model Charts Matching
              </label>
              <select
                value={activeMatching}
                onChange={(e) => setActiveMatching(e.target.value)}
                className="w-full rounded-lg border border-zinc-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-zinc-900"
              >
                {Object.entries(MATCH_NAMES).map(([k, label]) => (
                  <option key={k} value={k}>
                    {label}
                  </option>
                ))}
              </select>
            </div>

            <div className="p-3.5 rounded-xl bg-zinc-50 border border-zinc-200">
              <label className="text-[10.5px] font-bold uppercase text-zinc-500 flex items-center gap-1 mb-1.5">
                <SlidersHorizontal className="w-3.5 h-3.5" /> Matching Chart Model
              </label>
              <select
                value={activeModelForMatchChart}
                onChange={(e) => setActiveModelForMatchChart(e.target.value)}
                className="w-full rounded-lg border border-zinc-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-zinc-900"
              >
                {Object.entries(MODEL_NAMES).map(([k, label]) => (
                  <option key={k} value={k}>
                    {label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* 4 Interactive SVG Plots */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <InteractiveLineChartSVG
              title={`11-Point Interpolated P–R Curve — 4 Models (${MATCH_NAMES[activeMatching]}, ${queryForm})`}
              subtitle="Hover to inspect interpolated precision at each recall level • Click legend to toggle"
              xLabel="Recall"
              yLabel="Interpolated Precision"
              xTicks={recallTicks}
              maxX={1.0}
              stepX={0.1}
              formatX={(v) => v.toFixed(1)}
              series={modelsForChart.map((cfg) => ({
                key: cfg.model,
                name: MODEL_NAMES[cfg.model],
                color: MODEL_COLORS[cfg.model],
                showDots: true,
                points: cfg.macro.interpolated_11pt.map((p, idx) => ({ x: idx * 0.1, y: p }))
              }))}
            />

            <InteractiveLineChartSVG
              title={`11-Point Interpolated P–R Curve — Matching Functions (${MODEL_NAMES[activeModelForMatchChart]}, ${queryForm})`}
              subtitle="Compare Cosine, Dice, Jaccard, Dot Product & Euclidean • Click legend to toggle"
              xLabel="Recall"
              yLabel="Interpolated Precision"
              xTicks={recallTicks}
              maxX={1.0}
              stepX={0.1}
              formatX={(v) => v.toFixed(1)}
              series={matchingsForChart.map((cfg) => ({
                key: cfg.matching,
                name: MATCH_NAMES[cfg.matching] || cfg.matching,
                color: MATCH_COLORS[cfg.matching] || '#334155',
                showDots: true,
                points: cfg.macro.interpolated_11pt.map((p, idx) => ({ x: idx * 0.1, y: p }))
              }))}
            />

            <InteractiveGroupedBarChartSVG
              title={`Average Precision (AP) per Topic — 4 Models (${MATCH_NAMES[activeMatching]}, ${queryForm})`}
              subtitle="Hover a topic for exact AP & P@10 • Click any topic column to highlight in breakdown"
              queries={queryIds}
              configs={modelsForChart}
              selectedTopic={selectedTopic}
              onSelectTopic={setSelectedTopic}
            />

            <div className="flex flex-col gap-2">
              <InteractiveLineChartSVG
                title={`Mean P@k (k = 1..50) — 4 Models (${MATCH_NAMES[activeMatching]}, ${queryForm})`}
                subtitle={`Scrub slider or hover chart to inspect Precision at Rank k = ${pkCutoff}`}
                xLabel="Rank Cutoff k"
                yLabel="Precision@k"
                xTicks={pkTicks}
                maxX={50}
                stepX={1}
                formatX={(v) => `k=${Math.round(v)}`}
                externalX={pkCutoff}
                onSelectX={(x) => setPkCutoff(Math.max(1, Math.round(x)))}
                series={modelsForChart.map((cfg) => ({
                  key: cfg.model,
                  name: MODEL_NAMES[cfg.model],
                  color: MODEL_COLORS[cfg.model],
                  showDots: false,
                  points: cfg.macro.p_at_k_curve.map((p, idx) => ({ x: idx + 1, y: p }))
                }))}
              />
              <div className="flex items-center gap-3 px-3 py-2 rounded-lg bg-zinc-50 border border-zinc-200 text-xs">
                <span className="font-mono font-bold text-zinc-700 whitespace-nowrap">
                  Rank k = {pkCutoff}
                </span>
                <input
                  type="range"
                  min={1}
                  max={50}
                  value={pkCutoff}
                  onChange={(e) => setPkCutoff(Number(e.target.value))}
                  className="w-full accent-zinc-900 cursor-pointer"
                />
                <div className="hidden sm:flex items-center gap-2 font-mono text-[11px] whitespace-nowrap">
                  {modelsForChart.map((cfg) => (
                    <span key={cfg.model} style={{ color: MODEL_COLORS[cfg.model] }} className="font-bold">
                      {cfg.model.toUpperCase()}: {(cfg.macro.p_at_k_curve[pkCutoff - 1] ?? 0).toFixed(3)}
                    </span>
                  ))}
                </div>
              </div>
            </div>
          </div>

          {/* Filterable & Sortable Macro Summary Table */}
          <div className="border border-zinc-200 rounded-xl overflow-hidden">
            <div className="px-4 py-2.5 bg-zinc-50 border-b border-zinc-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div className="text-xs font-bold text-zinc-900 flex items-center gap-1.5">
                <Eye className="w-3.5 h-3.5 text-zinc-500" />
                Configuration Summary Table ({queryForm}) — click any row to inspect per-query metrics
              </div>
              <div className="flex flex-wrap items-center gap-1">
                {['all', 'bow', 'f', 'tf', 'tfidf'].map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setModelFilter(m)}
                    className={`px-2.5 py-0.5 rounded-md text-[11px] font-semibold cursor-pointer ${
                      modelFilter === m
                        ? 'bg-zinc-900 text-white'
                        : 'bg-white border border-zinc-200 text-zinc-700 hover:bg-zinc-100'
                    }`}
                  >
                    {m === 'all' ? 'All Models' : m.toUpperCase()}
                  </button>
                ))}
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-zinc-50/80 border-b border-zinc-200 text-zinc-600 uppercase text-[10px]">
                  <tr>
                    {[
                      { id: 'model', label: 'Model', align: 'left' },
                      { id: 'matching', label: 'Matching', align: 'left' },
                      { id: 'map', label: 'MAP', align: 'right' },
                      { id: 'p_at_5', label: 'P@5', align: 'right' },
                      { id: 'p_at_10', label: 'P@10', align: 'right' },
                      { id: 'p_at_20', label: 'P@20', align: 'right' },
                      { id: 'r_precision', label: 'R-Prec', align: 'right' },
                      { id: 'mrr', label: 'MRR', align: 'right' },
                      { id: 'ndcg_at_10', label: 'nDCG@10', align: 'right' }
                    ].map((col) => (
                      <th
                        key={col.id}
                        onClick={() => handleSort(col.id)}
                        className={`py-2.5 px-3 cursor-pointer hover:text-zinc-950 select-none ${
                          col.align === 'right' ? 'text-right' : ''
                        }`}
                      >
                        <span className="inline-flex items-center gap-1">
                          {col.label}
                          <ArrowUpDown
                            className={`w-3 h-3 ${
                              sortBy === col.id ? 'text-zinc-950' : 'text-zinc-300'
                            }`}
                          />
                        </span>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-100">
                  {sortedRanked.map((cfg) => {
                    const isSelected = activeDrillConfig?.id === cfg.id;
                    return (
                      <tr
                        key={cfg.id}
                        onClick={() => setSelectedConfigId(cfg.id)}
                        className={`cursor-pointer transition-colors ${
                          isSelected ? 'bg-emerald-50/80' : 'hover:bg-zinc-50/80'
                        }`}
                      >
                        <td className="py-2 px-3 font-semibold text-zinc-900">
                          <span className="inline-flex items-center gap-1.5">
                            <span
                              className="w-2 h-2 rounded-full"
                              style={{ backgroundColor: MODEL_COLORS[cfg.model] }}
                            />
                            {cfg.model.toUpperCase()}
                          </span>
                        </td>
                        <td className="py-2 px-3 font-mono text-zinc-700">{cfg.matching}</td>
                        <td className="py-2 px-3 text-right font-mono font-bold text-emerald-700">
                          {cfg.macro.map.toFixed(4)}
                        </td>
                        <td className="py-2 px-3 text-right font-mono">{cfg.macro.p_at_5.toFixed(4)}</td>
                        <td className="py-2 px-3 text-right font-mono">{cfg.macro.p_at_10.toFixed(4)}</td>
                        <td className="py-2 px-3 text-right font-mono">{cfg.macro.p_at_20.toFixed(4)}</td>
                        <td className="py-2 px-3 text-right font-mono">{cfg.macro.r_precision.toFixed(4)}</td>
                        <td className="py-2 px-3 text-right font-mono">{cfg.macro.mrr.toFixed(4)}</td>
                        <td className="py-2 px-3 text-right font-mono">{cfg.macro.ndcg_at_10.toFixed(4)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* Per-Query Breakdown Drill-Down */}
          {activeDrillConfig && (
            <div className="border border-zinc-200 rounded-xl overflow-hidden">
              <div className="px-4 py-2.5 bg-zinc-50 border-b border-zinc-200 flex items-center justify-between">
                <div className="text-xs font-bold text-zinc-900">
                  Per-Query Breakdown:{' '}
                  <span className="font-mono text-emerald-700">
                    {activeDrillConfig.model.toUpperCase()} + {activeDrillConfig.matching} ({queryForm})
                  </span>
                </div>
                {selectedTopic && (
                  <button
                    type="button"
                    onClick={() => setSelectedTopic(null)}
                    className="text-[11px] font-semibold text-zinc-600 hover:text-zinc-900 cursor-pointer"
                  >
                    Clear topic highlight ({selectedTopic})
                  </button>
                )}
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-xs text-left">
                  <thead className="bg-zinc-50/60 border-b border-zinc-100 text-zinc-500 text-[10px] uppercase">
                    <tr>
                      <th className="py-2 px-3">Topic (qid)</th>
                      <th className="py-2 px-3 text-right">Rel / Ret</th>
                      <th className="py-2 px-3 text-right">AP</th>
                      <th className="py-2 px-3 text-right">P@5</th>
                      <th className="py-2 px-3 text-right">P@10</th>
                      <th className="py-2 px-3 text-right">P@20</th>
                      <th className="py-2 px-3 text-right">R@10</th>
                      <th className="py-2 px-3 text-right">F1@10</th>
                      <th className="py-2 px-3 text-right">R-Prec</th>
                      <th className="py-2 px-3 text-right">RR</th>
                      <th className="py-2 px-3 text-right">nDCG@10</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-100">
                    {queryIds.map((qid) => {
                      const qm = activeDrillConfig.per_query?.[qid];
                      if (!qm) return null;
                      const isTopicHighlighted = selectedTopic === qid;
                      return (
                        <tr
                          key={qid}
                          onClick={() => setSelectedTopic(isTopicHighlighted ? null : qid)}
                          className={`cursor-pointer ${
                            isTopicHighlighted ? 'bg-amber-50' : 'hover:bg-zinc-50/70'
                          }`}
                        >
                          <td className="py-1.5 px-3 font-mono font-bold text-zinc-900">{qid}</td>
                          <td className="py-1.5 px-3 text-right font-mono text-zinc-600">
                            {qm.num_relevant_retrieved}/{qm.num_relevant} ({qm.num_retrieved})
                          </td>
                          <td className="py-1.5 px-3 text-right font-mono font-bold text-emerald-700">
                            {qm.ap.toFixed(4)}
                          </td>
                          <td className="py-1.5 px-3 text-right font-mono">{qm.p_at_5.toFixed(4)}</td>
                          <td className="py-1.5 px-3 text-right font-mono">{qm.p_at_10.toFixed(4)}</td>
                          <td className="py-1.5 px-3 text-right font-mono">{qm.p_at_20.toFixed(4)}</td>
                          <td className="py-1.5 px-3 text-right font-mono">{qm.r_at_10.toFixed(4)}</td>
                          <td className="py-1.5 px-3 text-right font-mono">{qm.f1_at_10.toFixed(4)}</td>
                          <td className="py-1.5 px-3 text-right font-mono">{qm.r_precision.toFixed(4)}</td>
                          <td className="py-1.5 px-3 text-right font-mono">{qm.rr.toFixed(4)}</td>
                          <td className="py-1.5 px-3 text-right font-mono">{qm.ndcg_at_10.toFixed(4)}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* Boolean Set-Based Table */}
          {booleans.length > 0 && (
            <div className="overflow-x-auto border border-zinc-200 rounded-xl">
              <div className="px-4 py-2 bg-zinc-50 border-b border-zinc-200 text-xs font-bold text-zinc-800">
                Boolean Model (Set-Based Evaluation — Unranked, {queryForm})
              </div>
              <table className="w-full text-xs text-left">
                <thead className="bg-zinc-50/60 border-b border-zinc-100 text-zinc-500 text-[10px] uppercase">
                  <tr>
                    <th className="py-2 px-3">Matching</th>
                    <th className="py-2 px-3 text-right">Precision</th>
                    <th className="py-2 px-3 text-right">Recall</th>
                    <th className="py-2 px-3 text-right">F1-Measure</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-100">
                  {booleans.map((b) => (
                    <tr key={b.id}>
                      <td className="py-2 px-3 font-mono font-semibold text-zinc-800">{b.matching}</td>
                      <td className="py-2 px-3 text-right font-mono">{b.macro.precision.toFixed(4)}</td>
                      <td className="py-2 px-3 text-right font-mono">{b.macro.recall.toFixed(4)}</td>
                      <td className="py-2 px-3 text-right font-mono font-bold text-zinc-900">
                        {b.macro.f1.toFixed(4)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
