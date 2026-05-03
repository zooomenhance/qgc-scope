// src/components/Sidebar.tsx
import React from 'react'
import { Cameras } from '../lib/qgc'
import { BasemapType } from '../types/mission'

interface SidebarProps {
  state: any
  actions: any
  retro: boolean
  setRetro: (v: boolean) => void
  basemap: BasemapType
  setBasemap: (v: BasemapType) => void
  lastNonRetro: React.MutableRefObject<BasemapType>
  snapshotPNG: () => void
}

export const Sidebar: React.FC<SidebarProps> = ({
  state, actions, retro, setRetro, basemap, setBasemap, lastNonRetro, snapshotPNG
}) => {
  const cameraKeys = Object.keys(Cameras)

  return (
    <div className="sidebar">
      <h1>Drone Flight Scoping Webapp</h1>
      
      <div className="row">
        <label>Theme</label>
        <div>
          <label className="small" style={{ display: 'inline-flex', gap: 8, alignItems: 'center' }}>
            <input type="checkbox" checked={retro} onChange={(e) => setRetro(e.target.checked)} />
            Retro (1999) mode
          </label>
        </div>
        {retro && <div className="marquee"> Welcome to my corner of the web</div>}
        {retro && (
          <div className="small" style={{ marginTop: 8 }}>
            <img src="/retro/netscape3.gif" alt="Netscape3" height={50} />
            &nbsp;Best viewed at 800×600
          </div>
        )}
      </div>

      <div className="row">
        <label>Camera</label>
        <select value={state.cameraKey} onChange={(e) => actions.setCameraKey(e.target.value)}>
          {cameraKeys.map((k) => (
            <option key={k} value={k}>
              {(Cameras as any)[k].name || k}
            </option>
          ))}
        </select>
      </div>

      <div className="row">
        <label>Basemap</label>
        <select
          value={basemap}
          disabled={retro}
          onChange={(e) => {
            const val = e.target.value as BasemapType
            setBasemap(val)
            if (val !== 'retro90s') lastNonRetro.current = val
          }}
        >
          <option value="streets">Streets (OSM)</option>
          <option value="satellite">Satellite (Esri)</option>
          <option value="usgs">USGS Topo</option>
          <option value="retro90s">Retro MapQuest</option>
        </select>
        {retro && <div className="small">Basemap locked to Retro MapQuest while Retro mode is on.</div>}
      </div>

      <div className="row">
        <label>Home</label>
        <button onClick={() => actions.setHome(state.center)}>Set to map center</button>
      </div>

      <div className="row">
        <label>Height AGL (m)</label>
        <input type="number" value={state.heightAGL} step={5} onChange={(e) => actions.setHeightAGL(Number(e.target.value) || 0)} />
      </div>

      <div className="row">
        <label>Overlap</label>
        <div>
          <input type="range" min={0} max={95} step={1}
            value={Math.round(state.overlap * 100)}
            onChange={(e) => actions.setOverlap(Number(e.target.value) / 100)}
            style={{ width: '100%' }}
          />
          <div className="small">{Math.round(state.overlap * 100)}%</div>
        </div>
      </div>

      <div className="row">
        <label>Sidelap</label>
        <div>
          <input type="range" min={0} max={95} step={1}
            value={Math.round(state.sidelap * 100)}
            onChange={(e) => actions.setSidelap(Number(e.target.value) / 100)}
            style={{ width: '100%' }}
          />
          <div className="small">{Math.round(state.sidelap * 100)}%</div>
        </div>
      </div>

      <div className="row">
        <label>Heading</label>
        <div>
          <input
            type="range" min={0} max={359} step={1}
            value={state.heading}
            onChange={(e) => actions.setHeading(Number(e.target.value))}
            style={{ width: '100%' }}
            aria-label="Heading degrees"
          />
          <div className="small">{state.heading}°</div>
        </div>
      </div>
      
      <div className="row">
        <label>Groundspeed (m/s)</label>
        <input type="number" value={state.groundspeed} onChange={(e) => actions.setGroundspeed(Number(e.target.value) || 0)} />
      </div>
      <div className="row">
        <label>Turn time (s)</label>
        <input type="number" value={state.turnTime} onChange={(e) => actions.setTurnTime(Number(e.target.value) || 0)} />
      </div>
      <div className="row">
        <label>Battery cap (minutes)</label>
        <input type="number" value={state.batteryCap} onChange={(e) => actions.setBatteryCap(Number(e.target.value) || 0)} />
      </div>

      <div className="row">
        <label>Crosshatch</label>
        <input type="checkbox" checked={state.crosshatch} onChange={(e) => actions.setCrosshatch(e.target.checked)} />
      </div>
      <div className="row">
        <label>Auto-segment (cap)</label>
        <input type="checkbox" checked={state.autoSegment} onChange={(e) => actions.setAutoSegment(e.target.checked)} />
      </div>

      <div className="row">
        <label>Snapshot</label>
        <button onClick={snapshotPNG}>Save PNG</button>
      </div>

      <div className="info">
        <div>Overlap: {Math.round(state.overlap * 100)}%</div>
        <div>Sidelap: {Math.round(state.sidelap * 100)}%</div>
        <div>Along-track trigger ≈ {state.along_m.toFixed(2)} m</div>
        <div>Across-track spacing ≈ {state.across_m.toFixed(2)} m</div>
        <div><strong>GSD: {state.gsd_cm?.toFixed(2)} cm/px</strong></div> 
        <div>AOI: {state.aoi ? 'Yes (planning inside polygon)' : 'None (draw to plan)'} </div>
        <div>Main path ≈ {(state.stats?.mainPathDistance_m / 1000).toFixed(2)} km</div>
        <div>Transit (to/from home) ≈ {(state.stats?.entryReturnDistance_m / 1000).toFixed(2)} km</div>
        <div><strong>Total distance</strong> ≈ {(state.stats?.totalDistance_m / 1000).toFixed(2)} km</div>
        <div>AOI area: {state.aoi ? `${state.stats?.aoiArea?.acres.toFixed(2)} ac` : '—'}</div>
        <div>Est. flight time ≈ {state.stats?.estTime_min?.toFixed(1)} min</div>
        <div>Photos ≈ {state.stats?.photoCount}</div>
        {state.autoSegment && state.segments && (
          <>
            <div style={{ marginTop: 6 }}><strong>Segments: {state.segments.length}</strong></div>
            <ul className="small" style={{ margin: '6px 0 0 16px' }}>
              {state.segments.map((s: any, i: number) => (
                <li key={i}>
                  #{i + 1}: {(s.distance_m/1000).toFixed(2)} km · {(s.time_s/60).toFixed(1)} min
                </li>
              ))}
            </ul>
          </>
        )}
        {retro && (
          <div className="small" style={{ marginTop: 8 }}>
            <img src="/retro/download.gif" alt="Download Plan" height={55} />
          </div>
        )}
      </div>

      <button onClick={actions.downloadPlan} disabled={!state.allLegs.length}>
        Download .plan
      </button>
      <p className="small">Tip: draw an AOI, set Home, tune heading/overlaps. Use auto-segment to split long runs by your battery cap.</p>
     
      {retro && (
        <div className="construction-zone">
          <img src="/retro/under_construction.gif" alt="Under Construction" />
          <div className="small" style={{ color: '#ff0', fontWeight: 'bold' }}>UNDER CONSTRUCTION</div>
          <img src="/retro/under_construction_worker.gif" alt="Worker" height="40" />
        </div>
      )}

      {retro && (
        <div className="retro-badges">
          <img src="/retro/badge_best_viewed_800x600.gif" alt="800x600" />
          <img src="/retro/badge_powered_by_frames.gif" alt="Powered by Frames" />
        </div>
      )}

      {retro && (
        <div className="small" style={{ marginTop: 8, textAlign: 'center' }}>
          <img src="/retro/guestbook.gif" height="80" alt="guestbook" />
          <img src="/retro/notepad.gif" height="60" alt="notepad" />
        </div>
      )}
    </div>
  )
}
