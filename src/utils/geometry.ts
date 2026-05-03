// src/utils/geometry.ts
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
import { LatLon, Segment } from '../types/mission'

export function buildGridInsidePolygon(
  poly: GeoJSON.Polygon,
  headingDeg: number,
  spacing_m: number
): LatLon[][] {
  const [minX, minY, maxX, maxY] = bbox(poly)
  const centerLon = (minX + maxX) / 2
  const centerLat = (minY + maxY) / 2

  const diag_m = turfDistance([minX, minY], [maxX, maxY], { units: 'kilometers' }) * 1000
  const lineLen_m = Math.max(500, diag_m * 2)

  const width_m =
    turfDistance([minX, centerLat], [maxX, centerLat], { units: 'kilometers' }) * 1000
  const height_m =
    turfDistance([centerLon, minY], [centerLon, maxY], { units: 'kilometers' }) * 1000
  const cover_m = Math.max(width_m, height_m) + spacing_m * 4

  const halfSteps = Math.ceil(cover_m / (2 * spacing_m))
  const ortho = (headingDeg + 90) % 360

  const pCenter: [number, number] = [centerLon, centerLat]
  const p1 = destination(pCenter, lineLen_m / 2000, headingDeg, { units: 'kilometers' }).geometry
    .coordinates
  const p2 = destination(pCenter, lineLen_m / 2000, (headingDeg + 180) % 360, {
    units: 'kilometers',
  }).geometry.coordinates
  const baseLine = lineString([p2, p1]) // [lon,lat]

  const polyFeat: GeoJSON.Feature<GeoJSON.Polygon> = { type: 'Feature', properties: {}, geometry: poly }
  const legs: LatLon[][] = []

  for (let i = -halfSteps; i <= halfSteps; i++) {
    const shifted = transformTranslate(baseLine, (i * spacing_m) / 1000, ortho, {
      units: 'kilometers',
    })

    let pieces: GeoJSON.Feature<GeoJSON.LineString>[]
    try {
      const split = lineSplit(shifted, polyFeat)
      pieces = split.features.length
        ? (split.features as GeoJSON.Feature<GeoJSON.LineString>[])
        : [shifted as unknown as GeoJSON.Feature<GeoJSON.LineString>]
    } catch {
      pieces = [shifted as unknown as GeoJSON.Feature<GeoJSON.LineString>]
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

export function connectLegs(legs: LatLon[][]): LatLon[] {
  const out: LatLon[] = []
  for (let i = 0; i < legs.length; i++) {
    const leg = legs[i]
    if (!leg || leg.length < 2) continue
    if (out.length === 0) out.push(...leg)
    else {
      const last = out[out.length - 1]
      const start = leg[0]
      if (last[0] !== start[0] || last[1] !== start[1]) out.push(start) // connector
      out.push(...leg.slice(1))
    }
  }
  return out
}

export function segmentByCap(
  legs: LatLon[][],
  speed_mps: number,
  turnTime_s: number,
  cap_min: number
): Segment[] {
  const budget_s = Math.max(60, cap_min * 60 - 60) // leave ~1 min reserve
  const segs: Segment[] = []
  let current: LatLon[][] = []
  let timeAccum = 0

  const legTimeAndDist = (leg: LatLon[]) => {
    if (!leg || leg.length < 2) return { t: 0, d: 0 }
    const ll = leg.map(([lat, lon]) => [lon, lat]) as [number, number][]
    const d = turfLength(lineString(ll), { units: 'kilometers' }) * 1000
    const t = speed_mps > 0 ? d / speed_mps : 0
    return { t, d }
  }

  legs.forEach((leg) => {
    const { t } = legTimeAndDist(leg)
    const extraTurn = turnTime_s // pessimistic; simple per-leg overhead

    if (current.length && (timeAccum + t + extraTurn > budget_s)) {
      const pathLatLon = connectLegs(current)
      const ll = pathLatLon.map(([lat, lon]) => [lon, lat]) as [number, number][]
      const segDist = turfLength(lineString(ll), { units: 'kilometers' }) * 1000
      segs.push({
        legs: current,
        pathLatLon: pathLatLon,
        distance_m: segDist,
        time_s: timeAccum,
      })
      current = []
      timeAccum = 0
    }

    current.push(leg)
    timeAccum += t + extraTurn
  })

  if (current.length) {
    const pathLatLon = connectLegs(current)
    const ll = pathLatLon.map(([lat, lon]) => [lon, lat]) as [number, number][]
    const segDist = turfLength(lineString(ll), { units: 'kilometers' }) * 1000
    segs.push({
      legs: current,
      pathLatLon: pathLatLon,
      distance_m: segDist,
      time_s: timeAccum,
    })
  }

  return segs
}
