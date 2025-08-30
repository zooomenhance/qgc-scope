// src/App.tsx
import React, { useEffect, useMemo, useRef, useState } from 'react'

// Runtime imports
import maplibregl from 'maplibre-gl'
import 'maplibre-gl/dist/maplibre-gl.css'
import MapboxDraw from 'maplibre-gl-draw'
import 'maplibre-gl-draw/dist/mapbox-gl-draw.css'

// Type-only imports
import type { GeoJSONSource, StyleSpecification } from 'maplibre-gl'
import type { Feature, LineString as GeoLineString } from 'geojson'

// Turf (geometry helpers)
import {
  bbox,
  distance as turfDistance,
  destination,
  transformTranslate,
  lineString,
  lineSplit,
  booleanPointInPolygon,
  midpoint,
  length as turfLength,
} from '@turf/turf'

// Your mission helpers
import { Cameras, makePlan, spacingFromOverlap } from './lib/qgc'

type LatLon = [number, number] // [lat, lon]

// Basemap
const baseStyle: StyleSpecification = {
  version: 8,
  sources: {
    // OpenStreetMap raster
    osm: {
      type: 'raster',
      tiles: ['https://tile.openstreetmap.org/{z}/{x}/{y}.png'],
      tileSize: 256,
      attribution: '© OpenStreetMap contributors',
    },
    // Esri World Imagery (satellite)
    esri: {
      type: 'raster',
      tiles: [
        'https://services.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}'
      ],
      tileSize: 256,
      attribution: 'Source: Esri, Maxar, Earthstar Geographics, and the GIS User Community',
    },
        // USGS Topo
    usgs: {
      type: 'raster',
      tiles: ['https://basemap.nationalmap.gov/arcgis/rest/services/USGSTopo/MapServer/tile/{z}/{y}/{x}'],
      tileSize: 256,
      attribution: 'Map data: USGS',
    },
  },
  layers: [
    // Put satellite under streets so we can toggle cleanly
    { id: 'basemap-sat', type: 'raster', source: 'esri' },
    { id: 'basemap-usgs', type: 'raster', source: 'usgs' },
    { id: 'basemap-osm', type: 'raster', source: 'osm' },
  ],
}

// Build grid INSIDE polygon
function buildGridInsidePolygon(
  poly: GeoJSON.Polygon,
  headingDeg: number,
  spacing_m: number
): LatLon[][] {
  const [minX, minY, maxX, maxY] = bbox(poly)
  const centerLon = (minX + maxX) / 2
  const centerLat = (minY + maxY) / 2

  const diag_m = turfDistance([minX, minY], [maxX, maxY], { units: 'kilometers' }) * 1000
  const lineLen_m = Math.max(500, diag_m * 2)

  const width_m = turfDistance([minX, centerLat], [maxX, centerLat], { units: 'kilometers' }) * 1000
  const height_m = turfDistance([centerLon, minY], [centerLon, maxY], { units: 'kilometers' }) * 1000
  const cover_m = Math.max(width_m, height_m) + spacing_m * 4

  const halfSteps = Math.ceil(cover_m / (2 * spacing_m))
  const ortho = (headingDeg + 90) % 360

  const pCenter: [number, number] = [centerLon, centerLat]
  const p1 = destination(pCenter, lineLen_m / 2000, headingDeg, { units: 'kilometers' }).geometry.coordinates
  const p2 = destination(pCenter, lineLen_m / 2000, (headingDeg + 180) % 360, { units: 'kilometers' }).geometry.coordinates
  const baseLine = lineString([p2, p1]) // [lon,lat]

  const polyFeat: GeoJSON.Feature<GeoJSON.Polygon> = { type: 'Feature', properties: {}, geometry: poly }
  const legs: LatLon[][] = []

  for (let i = -halfSteps; i <= halfSteps; i++) {
    const shifted = transformTranslate(baseLine, (i * spacing_m) / 1000, ortho, { units: 'kilometers' })
    let pieces: Feature<GeoLineString>[]
    try {
      const split = lineSplit(shifted, polyFeat)
      pieces = split.features.length ? (split.features as Feature<GeoLineString>[]) : [shifted as any]
    } catch {
      pieces = [shifted as any]
    }
    for (const seg of pieces) {
      const coords = seg.geometry?.coordinates
      if (!coords || coords.length < 2) continue
      const mid = midpoint(coords[0], coords[coords.length - 1])
      if (booleanPointInPolygon(mid, polyFeat)) {
        const path = coords.map(([lon, lat]) => [lat, lon]) as LatLon[]
        legs.push(legs.length % 2 === 0 ? path : [...path].reverse()) // zig-zag
      }
    }
  }
  return legs
}

// Connect legs to a single continuous path
function connectLegs(legs: LatLon[][]): LatLon[] {
  const out: LatLon[] = []
  for (let i = 0; i < legs.length; i++) {
    const leg = legs[i]
    if (!leg || leg.length < 2) continue
    if (out.length === 0) out.push(...leg)
    else {
      const last = out[out.length - 1]
      const start = leg[0]
      if (last[0] !== start[0] || last[1] !== start[1]) out.push(start)
      out.push(...leg.slice(1))
    }
  }
  return out
}

export default function App() {
  const mapRef = useRef<maplibregl.Map | null>(null)
  const mapContainer = useRef<HTMLDivElement | null>(null)

  const [center, setCenter] = useState<LatLon>([40.7608, -111.8910])
  const [heading, setHeading] = useState(0)
  const [heightAGL, setHeightAGL] = useState(100)
  const [overlap, setOverlap] = useState(0.75)
  const [sidelap, setSidelap] = useState(0.7)
  const [groundspeed, setGroundspeed] = useState(8)
  const [turnTime, setTurnTime] = useState(3)      // seconds per turn
  const [batteryCap, setBatteryCap] = useState(25) // minutes
  const [camera, setCamera] = useState(Cameras.Mavic3T_Wide)
  const [aoi, setAoi] = useState<GeoJSON.Polygon | null>(null)
  const [basemap, setBasemap] = useState<'streets' | 'satellite' | 'usgs'>('streets')
const cameraOptions = [
  { key: 'Mavic3T_Wide', label: 'Mavic 3T Wide', value: Cameras.Mavic3T_Wide },
  { key: 'Mavic3T_Tele', label: 'Mavic 3T Tele', value: Cameras.Mavic3T_Tele },
  { key: 'Phantom4Pro', label: 'Phantom 4 Pro', value: Cameras.Phantom4Pro },
  // ****Add more here as you expand Cameras*****
]
const { along_m, across_m } = useMemo(
  () => spacingFromOverlap(heightAGL, camera, overlap, sidelap),
  [heightAGL, camera, overlap, sidelap]
)


  const displayedLines: LatLon[][] = useMemo(() => {
    if (!aoi || !aoi.coordinates?.[0] || aoi.coordinates[0].length < 4) return []
    return buildGridInsidePolygon(aoi, heading, across_m)
  }, [aoi, heading, across_m])

  const gridGeoJSON = useMemo(
    () =>
      ({
        type: 'FeatureCollection',
        features: displayedLines.map((ln) => ({
          type: 'Feature',
          properties: {},
          geometry: { type: 'LineString', coordinates: ln.map(([lat, lon]) => [lon, lat]) },
        })),
      }) as GeoJSON.FeatureCollection,
    [displayedLines]
  )

  const pathGeoJSON = useMemo(
    () =>
      ({
        type: 'FeatureCollection',
        features: !displayedLines.length
          ? []
          : [
              {
                type: 'Feature',
                properties: {},
                geometry: {
                  type: 'LineString',
                  coordinates: connectLegs(displayedLines).map(([lat, lon]) => [lon, lat]),
                },
              },
            ],
      }) as GeoJSON.FeatureCollection,
    [displayedLines],
    // After: const displayedLines = useMemo(() => { ... }, [aoi, heading, across_m])
    console.log('legs count:', displayedLines.length)

  )
    // Total path distance (meters) from the continuous route
    const pathDistance_m = useMemo(() => {
    if (!displayedLines.length) return 0
    const coordsLonLat = connectLegs(displayedLines).map(([lat, lon]) => [lon, lat]) // [lon,lat]
    if (coordsLonLat.length < 2) return 0
    const ls = lineString(coordsLonLat)
    return turfLength(ls, { units: 'kilometers' }) * 1000
    }, [displayedLines])

    // Estimated flight time (minutes) at current groundspeed
// Estimated flight time including per-turn overhead
    const estTime_min = useMemo(() => {
    if (groundspeed <= 0 || pathDistance_m <= 0) return 0

    // Base time from distance
    const pure_secs = pathDistance_m / groundspeed

    // Overhead for turns
    const turns = Math.max(0, displayedLines.length - 1)
    const overhead_secs = turns * turnTime

    return (pure_secs + overhead_secs) / 60
    }, [pathDistance_m, groundspeed, displayedLines, turnTime])

    const photoCount = useMemo(() => {
    if (along_m <= 0 || pathDistance_m <= 0) return 0
    return Math.ceil(pathDistance_m / along_m)
    }, [pathDistance_m, along_m])
  useEffect(() => {
    if (mapRef.current || !mapContainer.current) return

    const map = new maplibregl.Map({
      container: mapContainer.current!,
      style: baseStyle,
      center: [center[1], center[0]],
      zoom: 14,
    })
    mapRef.current = map

    map.on('moveend', () => {
      const c = map.getCenter()
      setCenter([c.lat, c.lng])
    })

    // Draw control (cast is to satisfy MapLibre typings)
    const draw = new MapboxDraw({ displayControlsDefault: false, controls: { polygon: true, trash: true } })
    map.addControl(draw as unknown as maplibregl.IControl, 'top-left')

    map.on('draw.modechange' as any, (e: any) => {
      if (String(e.mode).startsWith('draw_polygon')) map.dragPan.disable()
      else map.dragPan.enable()
    })

    const updateAOIFromDraw = () => {
      try {
        const feats = (draw as any).getAll()
        const poly = feats.features.find((f: any) => f?.geometry?.type === 'Polygon') as GeoJSON.Feature<GeoJSON.Polygon> | undefined
        const ring = poly?.geometry?.coordinates?.[0]
        if (!poly || !ring || ring.length < 4) setAoi(null)
        else setAoi(poly.geometry)
      } catch (err) {
        console.error('AOI update error:', err)
        setAoi(null)
      }
    }
    map.on('draw.create' as any, updateAOIFromDraw)
    map.on('draw.update' as any, updateAOIFromDraw)
    map.on('draw.delete' as any, () => setAoi(null))
map.on('load', () => {
  map.addSource('grid', { type: 'geojson', data: gridGeoJSON })
  map.addLayer({
    id: 'grid-lines',
    type: 'line',
    source: 'grid',
    paint: { 'line-width': 2, 'line-color': '#00a' },
  })

  map.addSource('path', { type: 'geojson', data: pathGeoJSON })
  map.addLayer({
    id: 'path-line',
    type: 'line',
    source: 'path',
    paint: { 'line-width': 3, 'line-opacity': 0.95, 'line-color': '#f30' },
  })
    map.on('load', () => {
    // sources
    map.addSource('grid', { type: 'geojson', data: gridGeoJSON })
    map.addSource('path', { type: 'geojson', data: pathGeoJSON })

    // Put our lines above the draw polygon fills/strokes
    const before = 'gl-draw-polygon-stroke-inactive' // draw plugin layer id



  map.addControl(new maplibregl.NavigationControl({ showCompass: false }))
  map.addControl(new maplibregl.ScaleControl())
})


    map.addControl(new maplibregl.NavigationControl({ showCompass: false }))
    map.addControl(new maplibregl.ScaleControl())
    })

    return () => {
      map.remove()
      mapRef.current = null
    }
  }, [])
// A) Toggle visibility when basemap changes
    useEffect(() => {
    const map = mapRef.current
    if (!map || !map.isStyleLoaded()) return
    map.setLayoutProperty('basemap-osm', 'visibility', basemap === 'streets' ? 'visible' : 'none')
    map.setLayoutProperty('basemap-sat', 'visibility', basemap === 'satellite' ? 'visible' : 'none')
    map.setLayoutProperty('basemap-usgs', 'visibility', basemap === 'usgs'      ? 'visible' : 'none')
    // ✅ return nothing (void)
    }, [basemap])

    // B) Ensure correct visibility right after style loads
    useEffect(() => {
    const map = mapRef.current
    if (!map) return
    const onLoad = () => {
        map.setLayoutProperty('basemap-osm', 'visibility', basemap === 'streets' ? 'visible' : 'none')
        map.setLayoutProperty('basemap-sat', 'visibility', basemap === 'satellite' ? 'visible' : 'none')
        map.setLayoutProperty('basemap-usgs', 'visibility', basemap === 'usgs'      ? 'visible' : 'none')
    }
    map.on('load', onLoad)
    // ✅ return a cleanup function (void)
    return () => {
        map.off('load', onLoad)
    }
    }, [basemap])
useEffect(() => {
  const map = mapRef.current
  if (!map || !map.isStyleLoaded()) return

  const gridSrc = map.getSource('grid') as any
  const pathSrc = map.getSource('path') as any

  console.log('update grid/path:', !!gridSrc, !!pathSrc, 'legs:', displayedLines.length)

  if (gridSrc) gridSrc.setData(gridGeoJSON)
  if (pathSrc) pathSrc.setData(pathGeoJSON)
}, [gridGeoJSON, pathGeoJSON, displayedLines.length])


   useEffect(() => {
    const map = mapRef.current
    if (!map || !map.isStyleLoaded()) return
    const gridSrc = map.getSource('grid') as GeoJSONSource | undefined
    if (gridSrc) gridSrc.setData(gridGeoJSON as any)
    const pathSrc = map.getSource('path') as GeoJSONSource | undefined
    if (pathSrc) pathSrc.setData(pathGeoJSON as any)
  }, [gridGeoJSON, pathGeoJSON])
 
  function downloadPlan() {
    const plan = makePlan({
      homeLat: center[0],
      homeLon: center[1],
      relAlt_m: heightAGL,
      groundspeed_mps: groundspeed,
      trigger_m: Math.max(1, along_m),
      gridLines: displayedLines,
    })
    const blob = new Blob([JSON.stringify(plan, null, 2)], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = 'mission.plan'
    document.body.appendChild(a)
    a.click()
    a.remove()
    URL.revokeObjectURL(url)
  }

  return (
    <div className="app">
      <div className="sidebar">
        <h1>QGC Scoping Webapp</h1>
        <div className="row">
        <label>Basemap</label>
        <select value={basemap} onChange={(e) => setBasemap(e.target.value as any)}>
            <option value="streets">Streets (OSM)</option>
            <option value="satellite">Satellite (Esri)</option>
            <option value="usgs">USGS Topo</option>
        </select>
        </div>
        <div className="row">
          <label>Height AGL (m)</label>
          <input type="number"step={5} value={heightAGL} onChange={(e) => setHeightAGL(Number(e.target.value) || 0)} />
        </div>
        <div className="row">
          <label>Camera</label>
          <select
            value={cameraOptions.find(opt => opt.value === camera)?.key}
            onChange={(e) => {
              const selected = cameraOptions.find(opt => opt.key === e.target.value)
              if (selected) setCamera(selected.value)
            }}
          >
            {cameraOptions.map((opt) => (
              <option key={opt.key} value={opt.key}>{opt.label}</option>
            ))}
          </select>
        </div>
        {/* Overlap slider */}
        <div className="row">
        <label>Overlap</label>
        <div>
            <input
            type="range"
            min={0}
            max={95}          // keep some margin; 100% would make trigger distance 0
            step={5}
            value={Math.round(overlap * 100)}
            onChange={(e) => setOverlap(Number(e.target.value) / 100)}
            aria-label="Overlap percent"
            style={{ width: '100%' }}
            />
            <div className="small">{Math.round(overlap * 100)}%</div>
        </div>
        </div>

        {/* Sidelap slider */}
        <div className="row">
        <label>Sidelap</label>
        <div>
            <input
            type="range"
            min={0}
            max={95}
            step={5}
            value={Math.round(sidelap * 100)}
            onChange={(e) => setSidelap(Number(e.target.value) / 100)}
            aria-label="Sidelap percent"
            style={{ width: '100%' }}
            />
            <div className="small">{Math.round(sidelap * 100)}%</div>
        </div>
        </div>

        <div className="row">
          <label>Heading (deg)</label>
          <input type="number" value={heading} onChange={(e) => setHeading(Number(e.target.value) || 0)} />
        </div>
        <div className="row">
             <label>Turn time (s)</label>
             <input type="number" value={turnTime} onChange={(e) => setTurnTime(Number(e.target.value) || 0)} />
        </div>
        <div className="row">
             <label>Battery cap (min)</label>
             <input type="number" value={batteryCap} onChange={(e) => setBatteryCap(Number(e.target.value) || 0)} />
        </div>

        <div className="info">
          <div>Camera: {cameraOptions.find(opt => opt.value === camera)?.label}</div>
          <div>Along-track trigger ≈ {along_m.toFixed(2)} m</div>
          <div>Across-track spacing ≈ {across_m.toFixed(2)} m</div>
          <div>Path distance ≈ {(pathDistance_m/1000).toFixed(2)} km</div>          {/* ⬅️ new */}
          <div>Est. flight time ≈ {estTime_min.toFixed(1)} min</div> 
           
        </div>

        <button onClick={downloadPlan} disabled={!displayedLines.length}>Download .plan</button>
        <p className="small">Tip: click the polygon icon (top-left), click to add vertices, double-click to finish.</p>
      </div>

      <div className="map" ref={mapContainer} />
    </div>
  )
}
