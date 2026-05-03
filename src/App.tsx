// src/App.tsx
import React, { useEffect, useRef, useState } from 'react'
import './styles.css'
import { Sidebar } from './components/Sidebar'
import { MapView } from './components/MapView'
import { useMission } from './hooks/useMission'
import { BasemapType } from './types/mission'
import maplibregl from 'maplibre-gl'

export default function App() {
  const { state, actions } = useMission()
  const mapRef = useRef<maplibregl.Map | null>(null)
  const homeMarkerRef = useRef<maplibregl.Marker | null>(null)
  
  const [retro, setRetro] = useState(false)
  const [basemap, setBasemap] = useState<BasemapType>('usgs')
  const lastNonRetro = useRef<BasemapType>('streets')

  // Theme synchronization
  useEffect(() => {
    if (retro) {
      if (basemap !== 'retro90s') {
        if (['streets', 'satellite', 'usgs'].includes(basemap)) {
          lastNonRetro.current = basemap
        }
        setBasemap('retro90s')
      }
    } else {
      if (basemap === 'retro90s') setBasemap(lastNonRetro.current)
    }
  }, [retro])

  useEffect(() => {
    document.body.classList.toggle('retro', retro)
  }, [retro])

  const snapshotPNG = () => {
    const map = mapRef.current
    if (!map) return
    const canvas = map.getCanvas()
    const w = canvas.width, h = canvas.height

    const out = document.createElement('canvas')
    out.width = w; out.height = h
    const ctx = out.getContext('2d')!
    ctx.drawImage(canvas, 0, 0)

    const pad = 16
    const boxW = 350, boxH = 270
    ctx.fillStyle = 'rgba(255,255,255,0.9)'
    ctx.fillRect(pad, pad, boxW, boxH)
    ctx.strokeStyle = '#333'
    ctx.strokeRect(pad, pad, boxW, boxH)

    ctx.fillStyle = '#111'
    ctx.font = 'bold 24px sans-serif'
    ctx.fillText('Drone Flight Project Scoping', pad + 10, pad + 30)

    ctx.font = '14px sans-serif'
    const lines = [
      `Camera: ${state.camera?.name ?? state.cameraKey}`,
      `Alt: ${state.heightAGL} m AGL   Heading: ${state.heading}°`,
      `Speed: ${state.groundspeed} m/s   Turn: ${state.turnTime}s`,
      `Overlap/Sidelap: ${Math.round(state.overlap*100)}% / ${Math.round(state.sidelap*100)}%`,
      `Overlap trigger ≈ ${state.along_m.toFixed(2)} m`,
      `Flight line spacing ≈ ${state.across_m.toFixed(2)} m`,
      `GSD: ${state.gsd_cm.toFixed(2)} cm/px`,
      `Main path ≈ ${(state.stats.mainPathDistance_m / 1000).toFixed(2)} km`,
      `Transit Distance (to and from home) ≈ ${(state.stats.entryReturnDistance_m / 1000).toFixed(2)} km`,
      `Total dist: ${(state.stats.totalDistance_m/1000).toFixed(2)} km   Est time: ${state.stats.estTime_min.toFixed(1)} min`,
      `AOI: ${state.aoi ? state.stats.aoiArea.acres.toFixed(2) + ' ac' : '—'}`,
      `Photos: ${state.stats.photoCount}`,
      state.autoSegment ? `Segments: ${state.segments.length}` : `Segments: 1`,
    ]
    lines.forEach((t, i) => ctx.fillText(t, pad + 10, pad + 56 + i * 18))

    const url = out.toDataURL('image/png')
    const a = document.createElement('a')
    a.href = url
    a.download = 'mission_snapshot.png'
    document.body.appendChild(a)
    a.click()
    a.remove()
  }

  return (
    <div className="app">
      <Sidebar 
        state={state} 
        actions={actions} 
        retro={retro} 
        setRetro={setRetro} 
        basemap={basemap} 
        setBasemap={setBasemap}
        lastNonRetro={lastNonRetro}
        snapshotPNG={snapshotPNG}
      />
      <MapView 
        state={state} 
        actions={actions} 
        basemap={basemap} 
        mapRef={mapRef} 
        homeMarkerRef={homeMarkerRef} 
      />
    </div>
  )
}
