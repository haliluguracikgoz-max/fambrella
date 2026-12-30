/**
 * Shows the two styles in every language, with a few family members on top, because the map has one
 * job: to let them stand out. Settings live in the address: ?theme=dark&lang=ar&bare#zoom/lat/lng
 */
import { AttributionControl, Map as MapLibre, Marker } from "/preview/maplibre-gl.mjs";

const PLACES = {
  "İstanbul": [11, 41.03, 28.99],
  "İstanbul, sokak": [16, 41.0325, 28.9835],
  "Ankara": [12, 39.925, 32.85],
  "Bir köy": [14.5, 39.625, 34.963],
  "Bulgaristan sınırı": [10.6, 41.74, 26.45],
  "Kıbrıs": [9, 35.1, 33.3],
  "Berlin": [12, 52.515, 13.4],
  "Riyad": [11, 24.69, 46.7],
  "Türkiye": [5.2, 39, 35],
  "Dünya": [1.4, 25, 20],
};

/** Fictional people. The first one is the lit one. */
const PEOPLE = [
  ["A", "#acc7ff", 0, 0],
  ["M", "#96d9b4", -120, 90],
  ["Z", "#fab1b2", 140, 60],
  ["N", "#cbbdf9", 60, -130],
];

const root = document.documentElement;
const controls = document.querySelector("#controls").elements;
const query = new URLSearchParams(location.search);
if (query.has("bare")) document.body.classList.add("bare");
controls.theme.value = query.get("theme") === "dark" ? "dark" : "light";
controls.lang.value = query.get("lang") ?? "tr";
for (const name of Object.keys(PLACES)) controls.place.add(new Option(name));

const map = new MapLibre({
  container: "map",
  style: styleUrl(),
  hash: true,
  center: [PLACES["İstanbul"][2], PLACES["İstanbul"][1]],
  zoom: PLACES["İstanbul"][0],
  attributionControl: false,
  fadeDuration: query.has("bare") ? 0 : 300,
});
map.addControl(new AttributionControl({ compact: true }), "bottom-right");
window.map = map;

let markers = [];
function placePeople() {
  for (const marker of markers) marker.remove();
  if (query.has("alone")) return;
  const { x, y } = map.project(map.getCenter());
  markers = PEOPLE.map(([letter, tint, dx, dy], index) =>
    new Marker({ element: person(letter, tint, index === 0), anchor: "bottom" })
      .setLngLat(map.unproject([x + dx, y + dy]))
      .addTo(map));
}
map.once("load", placePeople);

controls.theme.addEventListener("change", restyle);
controls.lang.addEventListener("change", restyle);
controls.place.addEventListener("change", () => {
  const [zoom, lat, lng] = PLACES[controls.place.value];
  map.jumpTo({ center: [lng, lat], zoom });
  placePeople();
});
root.dataset.theme = controls.theme.value;

function restyle() {
  root.dataset.theme = controls.theme.value;
  query.set("theme", controls.theme.value);
  query.set("lang", controls.lang.value);
  history.replaceState(null, "", `?${query}${location.hash}`);
  map.setStyle(styleUrl());
}

function styleUrl() {
  return `${location.origin}/styles/${controls.theme.value}.json?lang=${controls.lang.value}`;
}

function person(letter, tint, lit) {
  const element = document.createElement("div");
  element.className = "person";
  element.innerHTML = `<svg width="44" height="52" viewBox="0 0 44 52" aria-hidden="true">
    <path d="M22 51l-6-9h12z" fill="${lit ? "#ffc42e" : "var(--ring)"}"/>
    <circle cx="22" cy="22" r="22" fill="${lit ? "#ffc42e" : "var(--ring)"}"/>
    <circle cx="22" cy="22" r="19" fill="${tint}"/>
    <text x="22" y="28" text-anchor="middle" font-size="17" font-weight="600" fill="#141e33">${letter}</text></svg>`;
  return element;
}
