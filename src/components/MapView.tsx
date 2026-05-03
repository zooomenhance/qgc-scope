// src/components/MapView.tsx
import React, { useEffect, useRef, useMemo } from 'react'
import maplibregl from 'maplibre-gl'
import 'maplibre-gl/dist/maplibre-gl.css'
import MapboxDraw from 'maplibre-gl-draw'
import 'maplibre-gl-draw/dist/mapbox-gl-draw.css'
import { BasemapType, LatLon } from '../types/mission'
import type { GeoJSONSource, StyleSpecification } from 'maplibre-gl'

const MAPTILER_KEY = import.meta.env.VITE_MAPTILER_KEY as string | undefined

const baseStyle: StyleSpecification = {
  version: 8,
  sources: {
    osm:  { type: 'raster', tiles: ['https://tile.openstreetmap.org/{z}/{x}/{y}.png'], tileSize: 256, attribution: '© OpenStreetMap' },
    esri: { type: 'raster', tiles: ['https://services.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}'], tileSize: 256, attribution: 'Esri' },
    usgs: { type: 'raster', tiles: ['https://basemap.nationalmap.gov/arcgis/rest/services/USGSTopo/MapServer/tile/{z}/{y}/{x}'], tileSize: 256, attribution: 'USGS' },
    retro90s: { type: 'raster', tiles: [''], tileSize: 256, attribution: 'Retro90s' }, 
  },
  layers: [
    { id: 'basemap-sat',  type: 'raster', source: 'esri' },
    { id: 'basemap-usgs', type: 'raster', source: 'usgs' },
    { id: 'basemap-osm',  type: 'raster', source: 'osm'  },
    { id: 'basemap-retro90s',  type: 'raster', source: 'retro90s'  },
  ],
}

const SEG_COLORS = ['#ff4d00', '#00a1ff', '#22a745', '#cc33cc', '#ffaa00', '#8b5cf6', '#e11d48']

function addRetro90sLayers(map: maplibregl.Map, key?: string) {
  if (key && !map.getSource('mtl-vector')) {
    map.addSource('mtl-vector', {
      type: 'vector',
      url: `https://api.maptiler.com/tiles/v3/tiles.json?key=${key}`,
    })
  }
  if (!map.getSource('mtl-vector')) return

  const beforeId = map.getLayer('grid-lines') ? 'grid-lines' : undefined

  if (!map.getLayer('retro-bg')) {
    map.addLayer({ id: 'retro-bg', type: 'background', paint: { 'background-color': '#f4f0e8' } }, beforeId)
  }
  if (!map.getLayer('retro-water')) {
    map.addLayer({ id: 'retro-water', type: 'fill', source: 'mtl-vector', 'source-layer': 'water', paint: { 'fill-color': '#a3c5ff' } }, beforeId)
  }
  if (!map.getLayer('retro-landuse')) {
    map.addLayer({ id: 'retro-landuse', type: 'fill', source: 'mtl-vector', 'source-layer': 'landuse', paint: { 'fill-color': '#e7f6e7', 'fill-opacity': 0.9 } }, beforeId)
  }
  if (!map.getLayer('retro-buildings')) {
    map.addLayer({ id: 'retro-buildings', type: 'fill', source: 'mtl-vector', 'source-layer': 'building', paint: { 'fill-color': '#ddd', 'fill-outline-color': '#111', 'fill-opacity': 0.85 } }, beforeId)
  }
  if (!map.getLayer('retro-road-case')) {
    map.addLayer({ id: 'retro-road-case', type: 'line', source: 'mtl-vector', 'source-layer': 'transportation', filter: ['in', ['get','class'], ['literal', ['motorway','trunk','primary','secondary','tertiary','minor','service']]], paint: { 'line-color': '#000', 'line-width': ['match', ['get','class'], 'motorway', 6, 'trunk', 5.5, 'primary', 5, 'secondary', 4, 'tertiary', 3.5, 2.5], 'line-opacity': 0.9 } }, beforeId)
  }
  if (!map.getLayer('retro-road')) {
    map.addLayer({ id: 'retro-road', type: 'line', source: 'mtl-vector', 'source-layer': 'transportation', filter: ['in', ['get','class'], ['literal', ['motorway','trunk','primary','secondary','tertiary','minor','service']]], paint: { 'line-color': ['match', ['get','class'], 'motorway', '#ffb347', 'trunk', '#ffb347', 'primary', '#ffd480', 'secondary', '#ffe7ad', 'tertiary', '#f6e7c1', '#e5dfd0'], 'line-width': ['match', ['get','class'], 'motorway', 4.5, 'trunk', 4, 'primary', 3.5, 'secondary', 3, 'tertiary', 2.5, 2], 'line-opacity': 0.95 } }, beforeId)
  }
  if (!map.getLayer('retro-road-names')) {
    map.addLayer({ id: 'retro-road-names', type: 'symbol', source: 'mtl-vector', 'source-layer': 'transportation_name', layout: { 'text-field': ['coalesce', ['get','name:en'], ['get','name']], 'text-font': ['Noto Sans Regular'], 'text-size': 11, 'symbol-placement': 'line', 'text-letter-spacing': 0.02 }, paint: { 'text-color': '#222', 'text-halo-color': '#fff', 'text-halo-width': 2 } }, beforeId)
  }
  if (!map.getLayer('retro-place-labels')) {
    map.addLayer({ id: 'retro-place-labels', type: 'symbol', source: 'mtl-vector', 'source-layer': 'place', layout: { 'text-field': ['coalesce', ['get','name:en'], ['get','name']], 'text-font': ['Noto Sans Regular'], 'text-size': ['match', ['get','class'], 'city',16,'town',13,'village',11,10], 'text-letter-spacing': 0 }, paint: { 'text-color':'#111','text-halo-color':'#fff','text-halo-width':2,'text-halo-blur':0 } }, beforeId)
  }
  if (!map.getLayer('retro-place-labels-shadow')) {
    map.addLayer({ id: 'retro-place-labels-shadow', type: 'symbol', source: 'mtl-vector', 'source-layer': 'place', layout: { 'text-field': ['coalesce', ['get','name:en'], ['get','name']], 'text-font': ['Noto Sans Regular'], 'text-size': ['match', ['get','class'], 'city',16,'town',13,'village',11,10], 'text-allow-overlap': true }, paint: { 'text-color':'#000', 'text-translate':[1,1], 'text-opacity':0.8 } }, 'retro-place-labels')
  }
  if (!map.getLayer('retro-road-names-shadow')) {
    map.addLayer({ id: 'retro-road-names-shadow', type: 'symbol', source: 'mtl-vector', 'source-layer': 'transportation_name', layout: { 'text-field': ['coalesce', ['get','name:en'], ['get','name']], 'text-font': ['Noto Sans Regular'], 'text-size': 11, 'symbol-placement': 'line', 'text-allow-overlap': true }, paint: { 'text-color':'#000', 'text-translate':[1,1], 'text-opacity':0.8 } }, 'retro-road-names')
  }

  ;[
    'retro-bg','retro-water','retro-landuse','retro-buildings',
    'retro-road-case','retro-road','retro-road-names','retro-place-labels',
    'retro-road-names-shadow','retro-place-labels-shadow',
  ].forEach(id => map.setLayoutProperty(id, 'visibility', 'none'))
}

interface MapViewProps {
  state: any
  actions: any
  basemap: BasemapType
  mapRef: React.MutableRefObject<maplibregl.Map | null>
  homeMarkerRef: React.MutableRefObject<maplibregl.Marker | null>
}

export const MapView: React.FC<MapViewProps> = ({
  state, actions, basemap, mapRef, homeMarkerRef
}) => {
  const mapContainer = useRef<HTMLDivElement | null>(null)
  const segLayerIdsRef = useRef<string[]>([])

  const gridGeoJSON = useMemo(() => ({
    type: 'FeatureCollection',
    features: state.allLegs.map((ln: LatLon[]) => ({
      type: 'Feature',
      properties: {},
      geometry: { type: 'LineString', coordinates: ln.map(([lat, lon]) => [lon, lat]) },
    })),
  }), [state.allLegs])

  const pathGeoJSON = useMemo(() => ({
    type: 'FeatureCollection',
    features: state.orientedPathLonLat.length
      ? [{ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: state.orientedPathLonLat } }]
      : [],
  }), [state.orientedPathLonLat])

  const entryGeoJSON = useMemo(() => ({
    type: 'FeatureCollection',
    features: state.entryCoords.length
      ? [{ type: 'Feature', properties: { role: 'entry' }, geometry: { type: 'LineString', coordinates: state.entryCoords } }]
      : [],
  }), [state.entryCoords])

  const returnGeoJSON = useMemo(() => ({
    type: 'FeatureCollection',
    features: state.returnCoords.length
      ? [{ type: 'Feature', properties: { role: 'return' }, geometry: { type: 'LineString', coordinates: state.returnCoords } }]
      : [],
  }), [state.returnCoords])

  useEffect(() => {
    if (mapRef.current || !mapContainer.current) return

    const styleWithGlyphs: StyleSpecification = {
      ...baseStyle,
      glyphs: MAPTILER_KEY
        ? `https://api.maptiler.com/fonts/{fontstack}/{range}.pbf?key=${MAPTILER_KEY}`
        : undefined,
    }

    const map = new maplibregl.Map({
      container: mapContainer.current!,
      style: styleWithGlyphs,
      center: [state.center[1], state.center[0]],
      zoom: 14,
      preserveDrawingBuffer: true,
    })
    mapRef.current = map

    map.on('moveend', () => {
      const c = map.getCenter()
      actions.setCenter([c.lat, c.lng])
    })

    map.on('load', () => {
      if (!map.getSource('grid')) map.addSource('grid', { type: 'geojson', data: gridGeoJSON })
      if (!map.getSource('path')) map.addSource('path', { type: 'geojson', data: pathGeoJSON })
      if (!map.getSource('path-entry')) map.addSource('path-entry', { type: 'geojson', data: entryGeoJSON })
      if (!map.getSource('path-return')) map.addSource('path-return', { type: 'geojson', data: returnGeoJSON })

      map.addLayer({ id: 'grid-lines', type: 'line', source: 'grid', paint: { 'line-width': 2, 'line-color': '#0077ff', 'line-opacity': 0.5 } })
      map.addLayer({ id: 'path-line', type: 'line', source: 'path', paint: { 'line-width': 3, 'line-color': '#ff4d00', 'line-opacity': 0.95 } })
      map.addLayer({ id: 'path-entry-line', type: 'line', source: 'path-entry', paint: { 'line-width': 2, 'line-color': '#666', 'line-dasharray': [2, 2], 'line-opacity': 0.9 } })
      map.addLayer({ id: 'path-return-line', type: 'line', source: 'path-return', paint: { 'line-width': 2, 'line-color': '#666', 'line-dasharray': [2, 2], 'line-opacity': 0.9 } })

      homeMarkerRef.current = new maplibregl.Marker({ color: '#1e90ff', draggable: true })
        .setLngLat([state.home[1], state.home[0]])
        .addTo(map)
      homeMarkerRef.current.on('dragend', () => {
        const ll = homeMarkerRef.current!.getLngLat()
        actions.setHome([ll.lat, ll.lng])
      })

      addRetro90sLayers(map, MAPTILER_KEY)

      // Add Draw control AFTER other layers to keep it on top
      const draw: any = new MapboxDraw({
        displayControlsDefault: false,
        controls: { polygon: true, trash: true },
        // Custom style for better visibility in neon retro mode
        styles: [
          // ACTIVE (being drawn)
          {
            id: 'gl-draw-polygon-fill-active',
            type: 'fill',
            filter: ['all', ['==', '$type', 'Polygon'], ['!=', 'mode', 'static']],
            paint: {
              'fill-color': '#f0f',
              'fill-outline-color': '#f0f',
              'fill-opacity': 0.1,
            },
          },
          {
            id: 'gl-draw-polygon-stroke-active',
            type: 'line',
            filter: ['all', ['==', '$type', 'Polygon'], ['!=', 'mode', 'static']],
            layout: { 'line-cap': 'round', 'line-join': 'round' },
            paint: {
              'line-color': '#f0f',
              'line-dasharray': [0.2, 2],
              'line-width': 4,
            },
          },
          // INACTIVE (already drawn)
          {
            id: 'gl-draw-polygon-fill-static',
            type: 'fill',
            filter: ['all', ['==', '$type', 'Polygon'], ['==', 'mode', 'static']],
            paint: {
              'fill-color': '#0ff',
              'fill-outline-color': '#0ff',
              'fill-opacity': 0.05,
            },
          },
          {
            id: 'gl-draw-polygon-stroke-static',
            type: 'line',
            filter: ['all', ['==', '$type', 'Polygon'], ['==', 'mode', 'static']],
            layout: { 'line-cap': 'round', 'line-join': 'round' },
            paint: {
              'line-color': '#0ff',
              'line-width': 3,
            },
          },
          // VERTICES
          {
            id: 'gl-draw-polygon-and-line-vertex-active',
            type: 'circle',
            filter: ['all', ['==', 'meta', 'vertex'], ['==', '$type', 'Point'], ['!=', 'mode', 'static']],
            paint: {
              'circle-radius': 6,
              'circle-color': '#fff',
              'circle-stroke-color': '#f0f',
              'circle-stroke-width': 2,
            },
          },
          // POINT (for point-based modes if any)
          {
            id: 'gl-draw-point-active',
            type: 'circle',
            filter: ['all', ['==', '$type', 'Point'], ['!=', 'mode', 'static']],
            paint: {
              'circle-radius': 8,
              'circle-color': '#f0f',
            },
          },
        ],
      })
      map.addControl(draw as any, 'top-left')

      map.on('draw.modechange' as any, (e: any) => {
        if (String(e.mode).startsWith('draw_polygon')) map.dragPan.disable()
        else map.dragPan.enable()
      })

      const updateAOIFromDraw = () => {
        try {
          const feats = draw.getAll()
          const poly = feats.features.find((f: any) => f?.geometry?.type === 'Polygon') as
            | GeoJSON.Feature<GeoJSON.Polygon>
            | undefined
          const ring = poly?.geometry?.coordinates?.[0]
          if (!poly || !ring || ring.length < 4) actions.setAoi(null)
          else actions.setAoi(poly.geometry)
        } catch {
          actions.setAoi(null)
        }
      }
      map.on('draw.create' as any, updateAOIFromDraw)
      map.on('draw.update' as any, updateAOIFromDraw)
      map.on('draw.delete' as any, () => actions.setAoi(null))

      // Trigger basemap update once loaded
      map.fire('basemap.update')
    })

    return () => { map.remove(); mapRef.current = null; homeMarkerRef.current = null }
  }, [])

  useEffect(() => {
    const map = mapRef.current
    if (!map || !map.isStyleLoaded()) return
    ;(map.getSource('grid') as GeoJSONSource | undefined)?.setData(gridGeoJSON as any)
    ;(map.getSource('path') as GeoJSONSource | undefined)?.setData(pathGeoJSON as any)
    ;(map.getSource('path-entry') as GeoJSONSource | undefined)?.setData(entryGeoJSON as any)
    ;(map.getSource('path-return') as GeoJSONSource | undefined)?.setData(returnGeoJSON as any)
  }, [gridGeoJSON, pathGeoJSON, entryGeoJSON, returnGeoJSON])

  useEffect(() => {
    const map = mapRef.current
    if (!map || !map.isStyleLoaded()) return

    const show = (id: string, vis: boolean) => {
      if (map.getLayer(id)) map.setLayoutProperty(id, 'visibility', vis ? 'visible' : 'none')
    }

    show('basemap-osm',  basemap === 'streets')
    show('basemap-sat',  basemap === 'satellite')
    show('basemap-usgs', basemap === 'usgs')
    show('basemap-retro90s', basemap === 'retro90s')

    const isRetro = basemap === 'retro90s'
    ;[
      'retro-bg','retro-water','retro-landuse','retro-buildings',
      'retro-road-case','retro-road','retro-road-names','retro-place-labels',
      'retro-road-names-shadow','retro-place-labels-shadow',
    ].forEach(id => show(id, isRetro))

    map.getCanvas().style.imageRendering = isRetro ? 'pixelated' : ''

    if (isRetro) {
      const crisp = (id: string) => {
        if (!map.getLayer(id)) return
        map.setPaintProperty(id, 'text-color', '#111')
        map.setPaintProperty(id, 'text-halo-color', '#fff')
        map.setPaintProperty(id, 'text-halo-width', 2)
        map.setPaintProperty(id, 'text-halo-blur', 0)
        try { map.setLayoutProperty(id, 'text-letter-spacing', 0) } catch {}
      }
      crisp('retro-road-names')
      crisp('retro-place-labels')
    }
  }, [basemap])

  useEffect(() => {
    const m = homeMarkerRef.current
    if (m) m.setLngLat([state.home[1], state.home[0]])
  }, [state.home])

  useEffect(() => {
    const map = mapRef.current
    if (!map || !map.isStyleLoaded()) return

    const showSingle = !state.autoSegment
    ;['path-line', 'path-entry-line', 'path-return-line'].forEach((id) => {
      if (map.getLayer(id)) map.setLayoutProperty(id, 'visibility', showSingle ? 'visible' : 'none')
    })

    segLayerIdsRef.current.forEach((id) => {
      if (map.getLayer(id)) map.removeLayer(id)
      const srcId = `${id}-src`
      if (map.getSource(srcId)) map.removeSource(srcId)
    })
    segLayerIdsRef.current = []

    if (!state.autoSegment) return

    state.segments.forEach((seg: any, i: number) => {
      const id = `seg-${i + 1}`
      const srcId = `${id}-src`
      const color = SEG_COLORS[i % SEG_COLORS.length]
      const gj = {
        type: 'FeatureCollection',
        features: seg.pathLatLon.length
          ? [{ type: 'Feature', properties: { seg: i + 1 }, geometry: { type: 'LineString', coordinates: seg.pathLatLon.map(([lat, lon]: any) => [lon, lat]) } }]
          : [],
      } as GeoJSON.FeatureCollection

      if (!map.getSource(srcId)) map.addSource(srcId, { type: 'geojson', data: gj })
      if (!map.getLayer(id)) {
        map.addLayer({
          id,
          type: 'line',
          source: srcId,
          paint: { 'line-width': 4, 'line-color': color, 'line-opacity': 0.95 },
        })
      }
      segLayerIdsRef.current.push(id)
    })
  }, [state.autoSegment, state.segments])

  return <div className="map" ref={mapContainer} />
}
