import React, { useEffect, useRef, useState } from 'react';
import { Sun, Wind, Bone, Maximize, Camera, RotateCw, Mountain, Sparkles, Trees } from 'lucide-react';
import { useStore } from '../state/store.js';
import { engine } from '../state/engine.js';
import { NumberField, Toggle } from './controls/NumberField.jsx';

const LODS = [
  [0, 'LOD0'],
  [1, 'LOD1'],
  [2, 'LOD2'],
  [3, 'LOD3'],
  ['auto', 'Auto'],
];

const MODES = [
  ['lit', 'Lit'],
  ['albedo', 'Albedo'],
  ['ao', 'AO'],
  ['wind', 'Wind'],
  ['wireframe', 'Wire'],
];

export function ViewportOverlay() {
  const view = useStore((s) => s.view);
  const result = useStore((s) => s.result);
  const generating = useStore((s) => s.generating);
  const bakeMs = useStore((s) => s.bakeMs);
  const lodStats = useStore((s) => s.lodStats);
  const activeLod = useStore((s) => s.activeLod);
  const lodDistance = useStore((s) => s.lodDistance);
  const forestTrees = useStore((s) => s.forestTrees);
  const { setView } = useStore.getState();
  const [envOpen, setEnvOpen] = useState(false);
  const envRef = useRef(null);
  useEffect(() => {
    if (!envOpen) return;
    const close = (e) => envRef.current && !envRef.current.contains(e.target) && setEnvOpen(false);
    window.addEventListener('pointerdown', close, true);
    return () => window.removeEventListener('pointerdown', close, true);
  }, [envOpen]);

  const s = activeLod > 0 ? lodStats[activeLod] ?? result?.stats : result?.stats;
  const fmt = (n) => (n >= 1000 ? `${(n / 1000).toFixed(n >= 100000 ? 0 : 1)}k` : String(n));

  return (
    <>
      <div className="vp-top-left">
        {/* Desktop segmented bars */}
        <div className="segmented small vp-desktop-seg">
          {MODES.map(([k, l]) => (
            <button key={k} className={view.mode === k ? 'active' : ''} onClick={() => setView({ mode: k })}>{l}</button>
          ))}
        </div>
        <div className="segmented small vp-desktop-seg" title="Preview the exported LODs (LOD3 = billboard impostor). Auto switches by camera distance with the Godot visibility ranges.">
          {LODS.map(([k, l]) => (
            <button key={k} className={view.lod === k ? 'active' : ''} onClick={() => setView({ lod: k })}>
              {view.lod === 'auto' && k === activeLod ? <u>{l}</u> : l}
            </button>
          ))}
        </div>

        {/* Mobile compact glass pills */}
        <div className="vp-mobile-pills">
          <select
            className="vp-pill-select"
            aria-label="View mode"
            value={view.mode}
            onChange={(e) => setView({ mode: e.target.value })}
          >
            {MODES.map(([k, l]) => (
              <option key={k} value={k}>{l}</option>
            ))}
          </select>
          <select
            className="vp-pill-select"
            aria-label="LOD level"
            value={String(view.lod)}
            onChange={(e) => setView({ lod: e.target.value === 'auto' ? 'auto' : Number(e.target.value) })}
          >
            {LODS.map(([k, l]) => (
              <option key={String(k)} value={String(k)}>
                {view.lod === 'auto' && k === activeLod ? `${l} (L${activeLod})` : l}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="vp-top-right">
        <div className="env" ref={envRef}>
          <button className={`icon-btn glass ${envOpen ? 'active' : ''}`} title="Sun, wind & foliage shader" onClick={() => setEnvOpen(!envOpen)}>
            <Sun size={16} />
          </button>
          {envOpen && (
            <div className="env-pop">
              <div className="env-title"><Sun size={13} /> Sun & scene</div>
              <NumberField label="Azimuth" value={view.sunAzimuth} min={0} max={360} step={1} suffix="°" onChange={(v) => setView({ sunAzimuth: v })} />
              <NumberField label="Elevation" value={view.sunElevation} min={2} max={88} step={1} suffix="°" onChange={(v) => setView({ sunElevation: v })} />
              <Toggle label="Ground plane" value={!!view.ground} onChange={(v) => setView({ ground: v })} />
              <Toggle label="Turntable spin" value={!!view.autoRotate} onChange={(v) => setView({ autoRotate: v })} />
              <div className="env-title"><Wind size={13} /> Wind preview</div>
              <NumberField label="Strength" value={view.wind} min={0} max={2} step={0.01} onChange={(v) => setView({ wind: v })} />
              <NumberField label="Direction" value={view.windDir} min={0} max={360} step={1} suffix="°" onChange={(v) => setView({ windDir: v })} />
              <div className="env-title"><Sparkles size={13} /> Foliage volume shader</div>
              <Toggle
                label="Center volume"
                value={view.leafVolume !== false}
                hint="Toggle center-calculated normals and camera card puff"
                onChange={(v) => setView({ leafVolume: v })}
              />
              <NumberField
                label="Center normals"
                value={view.centerNormals ?? 1}
                min={0}
                max={1}
                step={0.01}
                hint="0 = flat card normals, 1 = spherical cluster & canopy normals"
                onChange={(v) => setView({ centerNormals: v, leafVolume: true })}
              />
              <NumberField
                label="Card puff"
                value={view.leafPuff ?? 0}
                min={0}
                max={1.5}
                step={0.01}
                hint="Opens leaf cards toward the camera and fades the ones seen edge-on. Only in this viewport and the Godot shader: 0 shows the cards as Caldera draws them."
                onChange={(v) => setView({ leafPuff: v, leafVolume: true })}
              />
            </div>
          )}
        </div>
        <button
          className={`icon-btn glass ${view.leafVolume !== false ? 'active' : ''}`}
          title="Toggle foliage center-normals & camera puff shader"
          onClick={() => setView({ leafVolume: view.leafVolume === false })}
        >
          <Sparkles size={16} />
        </button>
        <button
          className={`icon-btn glass ${view.forest ? 'active' : ''}`}
          title="Forest view: this tree in a small wood of copies of itself, to judge it among many"
          onClick={() => setView({ forest: !view.forest })}
        >
          <Trees size={16} />
        </button>
        <button className={`icon-btn glass ${view.wind > 0 ? 'active' : ''}`} title="Toggle wind" onClick={() => setView({ wind: view.wind > 0 ? 0 : 0.35 })}>
          <Wind size={16} />
        </button>
        <button className={`icon-btn glass ${view.skeleton ? 'active' : ''}`} title="Skeleton overlay" onClick={() => setView({ skeleton: !view.skeleton })}>
          <Bone size={16} />
        </button>
        <button className={`icon-btn glass vp-desktop-only ${view.ground ? 'active' : ''}`} title="Ground" onClick={() => setView({ ground: !view.ground })}>
          <Mountain size={16} />
        </button>
        <button className={`icon-btn glass vp-desktop-only ${view.autoRotate ? 'active' : ''}`} title="Turntable" onClick={() => setView({ autoRotate: !view.autoRotate })}>
          <RotateCw size={16} />
        </button>
        <button className="icon-btn glass" title={view.forest ? 'Frame forest (F)' : 'Frame tree (F)'} onClick={() => engine.viewer?.frame()}>
          <Maximize size={16} />
        </button>
        <button
          className="icon-btn glass"
          title="Save screenshot"
          onClick={() => {
            const url = engine.viewer?.snapshot(1600);
            if (!url) return;
            const a = document.createElement('a');
            a.href = url;
            a.download = `${useStore.getState().doc.name || 'tree'}.png`;
            a.click();
          }}
        >
          <Camera size={16} />
        </button>
      </div>

      <div className="vp-stats">
        <span className={`dot ${generating ? 'busy' : ''}`} />
        {s ? (
          <>
            {view.lod !== 0 && (
              <span><b>LOD{activeLod}</b>{activeLod === 3 ? ' billboard' : ''}{lodDistance != null ? ` · ${lodDistance.toFixed(0)} m` : ''}</span>
            )}
            <span><b>{fmt(s.triangles)}</b> tris</span>
            {forestTrees > 0 && <span>× <b>{forestTrees}</b> trees</span>}
            <span className="vp-stat-extra"><b>{fmt(s.vertices)}</b> verts</span>
            <span className="vp-stat-extra"><b>{s.drawCalls}</b> draws</span>
            <span><b>{fmt(s.leaves || 0)}</b> leaves</span>
            <span className="dim vp-stat-extra">gen {s.ms} ms{bakeMs ? ` · bake ${bakeMs} ms` : ''}</span>
          </>
        ) : (
          <span className="dim">Generating…</span>
        )}
      </div>
      {result?.warnings?.length > 0 && (
        <div className="vp-warn">{result.warnings.map((w, i) => <div key={i}>{w}</div>)}</div>
      )}
    </>
  );
}
