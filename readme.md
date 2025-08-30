# QGC Scoping Webapp (MVP)


A tiny browser app to scope UAS mapping jobs and export QGroundControl `*.plan` files without connecting to a vehicle.


## Features
- Set altitude, overlap, sidelap, heading, line length and count
- See a live grid overlay on a MapLibre map
- One-click download of a valid QGC `.plan` with camera trigger distance and waypoints


## Quick start
```bash
npm i
npm run dev
```
Open the local URL from Vite. Pan/zoom to your area of interest; the grid centers on the map center.


## Notes
- Map style uses the public MapLibre demo style. Replace `styleURL` in `src/App.tsx` with your own.
- The grid is a simple lawnmower and **does not clip to polygons** yet. Next steps: polygon drawing + line clipping with Turf.
- Terrain/AGL is constant. Next steps: sample a DEM and vary per-waypoint altitude offsets.
- Camera model is a single preset (Mavic 3T Wide). Add your own in `src/lib/qgc.ts`.


## License
Apache-2.0