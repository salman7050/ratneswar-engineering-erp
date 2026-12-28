export const categories = [
  "Daily progress",
  "Safety inspection",
  "Maintenance",
  "Shutdown permit",
  "Vehicle & diesel",
  "BG expiry",
  "Retention",
  "Contract renewal",
  "RA bill",
  "Equipment",
  "Completion certificate",
] as const;
export function distanceM(lat: number, lng: number, x: number, y: number) {
  const r = Math.PI / 180;
  const h =
    Math.sin(((x - lat) * r) / 2) ** 2 +
    Math.cos(lat * r) * Math.cos(x * r) * Math.sin(((y - lng) * r) / 2) ** 2;
  return 12742000 * Math.asin(Math.sqrt(Math.min(1, h)));
}
export function inZone(distance: number, accuracy: number, radius: number) {
  return (
    accuracy > 0 &&
    accuracy <= 50 &&
    distance >= 0 &&
    distance + accuracy <= radius
  );
}
export function indianTime(t = new Date()) {
  const iso = new Date(+t + 19800000).toISOString();
  return { day: iso.slice(0, 10), time: iso.slice(11, 16) };
}
