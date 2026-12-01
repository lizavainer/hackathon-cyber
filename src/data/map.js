// The real map under the picture: standard OpenStreetMap tiles.
// They need internet, and a page served from a web address (npm run dev, or a hosted build): the tile
// server refuses pages opened straight from disk. When tiles do not load, the app falls back to the
// schematic holographic map by itself. To use another tile provider, change `url` and `attribution`.

export const TILES = {
  url: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
  attribution: '© OpenStreetMap contributors',
  link: 'https://www.openstreetmap.org/copyright',
  minZoom: 12,
  maxZoom: 18,
}

export const TILE_VIEWS = {
  city: { lat: 31.2555, lng: 34.789, zoom: 13 },
  north: { lat: 31.267, lng: 34.797, zoom: 15 },
  centre: { lat: 31.248, lng: 34.793, zoom: 15 },
}
