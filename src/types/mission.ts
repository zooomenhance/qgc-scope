// src/types/mission.ts
import type { GeoJSON } from 'geojson'

export type LatLon = [number, number] // [lat, lon]

export type Segment = {
  legs: LatLon[][]     // legs included
  pathLatLon: LatLon[] // connected path (lat,lon)
  distance_m: number
  time_s: number
}

export type MissionStats = {
  mainPathDistance_m: number
  entryReturnDistance_m: number
  totalDistance_m: number
  estTime_min: number
  photoCount: number
  aoiArea: {
    m2: number
    acres: number
  }
}

export type BasemapType = 'streets' | 'satellite' | 'usgs' | 'retro90s'
