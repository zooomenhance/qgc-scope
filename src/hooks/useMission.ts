// src/hooks/useMission.ts
import { useState, useMemo, useRef, useEffect } from 'react'
import {
  distance as turfDistance,
  lineString,
  length as turfLength,
  area as turfArea,
} from '@turf/turf'
import { LatLon, Segment, MissionStats } from '../types/mission'
import { buildGridInsidePolygon, connectLegs, segmentByCap } from '../utils/geometry'
import { Cameras, spacingFromOverlap, makePlan } from '../lib/qgc'

export function useMission() {
  const [center, setCenter] = useState<LatLon>([40.7608, -111.891])
  const [heading, setHeading] = useState(0)
  const [heightAGL, setHeightAGL] = useState(100)
  const [overlap, setOverlap] = useState(0.75)
  const [sidelap, setSidelap] = useState(0.7)
  const [groundspeed, setGroundspeed] = useState(8)
  const [turnTime, setTurnTime] = useState(3)
  const [batteryCap, setBatteryCap] = useState(25)
  const [crosshatch, setCrosshatch] = useState(false)
  const [autoSegment, setAutoSegment] = useState(false)
  const [aoi, setAoi] = useState<GeoJSON.Polygon | null>(null)
  const [home, setHome] = useState<LatLon>([center[0], center[1]])
  
  const cameraKeys = Object.keys(Cameras)
  const [cameraKey, setCameraKey] = useState<string>(cameraKeys[0] || 'Mavic3T_Wide')
  const camera = useMemo(() => (Cameras as any)[cameraKey], [cameraKey])

  const { along_m, across_m } = useMemo(
    () => spacingFromOverlap(heightAGL, camera, overlap, sidelap),
    [heightAGL, camera, overlap, sidelap]
  )

  const gsd_cm = useMemo(() => {
    if (!camera || !heightAGL) return 0
    const GSD_m_per_px = (heightAGL * (camera.sensorWidth_mm / camera.focalLength_mm)) / camera.imageWidth_px
    return GSD_m_per_px * 100
  }, [heightAGL, camera])

  const legsPrimary = useMemo(() => {
    if (!aoi || !aoi.coordinates?.[0] || aoi.coordinates[0].length < 4) return []
    return buildGridInsidePolygon(aoi, heading, across_m)
  }, [aoi, heading, across_m])

  const legsCross = useMemo(() => {
    if (!crosshatch || !aoi) return []
    return buildGridInsidePolygon(aoi, (heading + 90) % 360, across_m)
  }, [aoi, crosshatch, heading, across_m])

  const allLegs = useMemo(
    () => (crosshatch ? [...legsPrimary, ...legsCross] : legsPrimary),
    [legsPrimary, legsCross, crosshatch]
  )

  const rawPathLatLon = useMemo(() => connectLegs(allLegs), [allLegs])

  const orientedPathLonLat = useMemo(() => {
    if (rawPathLatLon.length < 2) return []
    const pathLL = rawPathLatLon.map(([lat, lon]) => [lon, lat] as [number, number])
    const homeLL: [number, number] = [home[1], home[0]]
    const dStart = turfDistance(homeLL, pathLL[0], { units: 'kilometers' })
    const dEnd = turfDistance(homeLL, pathLL[pathLL.length - 1], { units: 'kilometers' })
    return dStart <= dEnd ? pathLL : [...pathLL].reverse()
  }, [rawPathLatLon, home])

  const entryCoords = useMemo(() => {
    if (orientedPathLonLat.length < 2) return []
    return [[home[1], home[0]], orientedPathLonLat[0]] as [number, number][]
  }, [orientedPathLonLat, home])

  const returnCoords = useMemo(() => {
    if (orientedPathLonLat.length < 2) return []
    return [orientedPathLonLat[orientedPathLonLat.length - 1], [home[1], home[0]]] as [number, number][]
  }, [orientedPathLonLat, home])

  const mainPathDistance_m = useMemo(() => {
    if (orientedPathLonLat.length < 2) return 0
    return turfLength(lineString(orientedPathLonLat), { units: 'kilometers' }) * 1000
  }, [orientedPathLonLat])

  const entryReturnDistance_m = useMemo(() => {
    let sum = 0
    if (entryCoords.length === 2) sum += turfLength(lineString(entryCoords), { units: 'kilometers' }) * 1000
    if (returnCoords.length === 2) sum += turfLength(lineString(returnCoords), { units: 'kilometers' }) * 1000
    return sum
  }, [entryCoords, returnCoords])

  const totalDistance_m = mainPathDistance_m + entryReturnDistance_m

  const estTime_min = useMemo(() => {
    if (groundspeed <= 0 || totalDistance_m <= 0) return 0
    const pure_secs = totalDistance_m / groundspeed
    const turns = Math.max(0, allLegs.length - 1)
    const overhead_secs = turns * turnTime
    return (pure_secs + overhead_secs) / 60
  }, [totalDistance_m, groundspeed, allLegs.length, turnTime])

  const photoCount = useMemo(() => {
    if (along_m <= 0 || mainPathDistance_m <= 0) return 0
    return Math.ceil(mainPathDistance_m / along_m)
  }, [mainPathDistance_m, along_m])

  const aoiArea = useMemo(() => {
    if (!aoi?.coordinates?.[0] || aoi.coordinates[0].length < 4) {
      return { m2: 0, acres: 0 }
    }
    const feat = { type: 'Feature', properties: {}, geometry: aoi } as GeoJSON.Feature<GeoJSON.Polygon>
    const m2 = turfArea(feat)
    return { m2, acres: m2 / 4046.8564224 }
  }, [aoi])

  const segments = useMemo(() => {
    if (!autoSegment) return [{
      legs: allLegs,
      pathLatLon: rawPathLatLon,
      distance_m: mainPathDistance_m,
      time_s: estTime_min * 60,
    }]
    return segmentByCap(allLegs, groundspeed, turnTime, batteryCap)
  }, [autoSegment, allLegs, rawPathLatLon, mainPathDistance_m, estTime_min, groundspeed, turnTime, batteryCap])

  const downloadPlan = () => {
    const plan = makePlan({
      homeLat: home[0],
      homeLon: home[1],
      relAlt_m: heightAGL,
      groundspeed_mps: groundspeed,
      trigger_m: Math.max(1, along_m),
      gridLines: allLegs,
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

  return {
    state: {
      center, heading, heightAGL, overlap, sidelap, groundspeed,
      turnTime, batteryCap, crosshatch, autoSegment, cameraKey,
      camera, aoi, home, gsd_cm, along_m, across_m, segments,
      allLegs, orientedPathLonLat, entryCoords, returnCoords,
      stats: {
        mainPathDistance_m, entryReturnDistance_m, totalDistance_m,
        estTime_min, photoCount, aoiArea
      }
    },
    actions: {
      setCenter, setHeading, setHeightAGL, setOverlap, setSidelap,
      setGroundspeed, setTurnTime, setBatteryCap, setCrosshatch,
      setAutoSegment, setCameraKey, setAoi, setHome, downloadPlan
    }
  }
}
