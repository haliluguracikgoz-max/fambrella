/** Reads and writes Mapbox Vector Tiles (version 2). */
import { PbfReader, PbfWriter } from "pbf";

export const POINT = 1;
export const LINE = 2;
export const POLYGON = 3;

export type Value = string | number | boolean;

export interface Feature {
  type: number;
  /** Pairs of indexes into the keys and values of the layer. */
  tags: number[];
  /** Commands and zigzag deltas, exactly as the specification stores them. */
  geometry: number[];
}

export interface Layer {
  name: string;
  extent: number;
  keys: string[];
  values: Value[];
  features: Feature[];
}

export function valueOf(layer: Layer, feature: Feature, key: string): Value | undefined {
  for (let i = 0; i < feature.tags.length; i += 2) {
    if (layer.keys[feature.tags[i]!] === key) return layer.values[feature.tags[i + 1]!];
  }
  return undefined;
}

/** Decodes the layers `wanted` says yes to; the others are skipped without being read. */
export function decodeTile(data: Uint8Array, wanted: (layer: string) => boolean = () => true): Layer[] {
  if (data.length === 0) return [];
  return new PbfReader(data).readFields((tag, layers: Layer[], pbf) => {
    if (tag !== 3) return;
    const end = pbf.readVarint() + pbf.pos;
    const start = pbf.pos;
    const name = pbf.readFields((field, found: { name: string }, inner) => {
      if (field === 1) found.name = inner.readString();
    }, { name: "" }, end).name;
    if (wanted(name)) {
      pbf.pos = start;
      const layer: Layer = { name, extent: 4096, keys: [], values: [], features: [] };
      layers.push(pbf.readFields(readLayerField, layer, end));
    }
    pbf.pos = end;
  }, []);
}

export function encodeTile(layers: readonly Layer[]): Uint8Array {
  const pbf = new PbfWriter();
  for (const layer of layers) {
    if (layer.features.length > 0) pbf.writeMessage(3, writeLayer, layer);
  }
  return pbf.finish();
}

function readLayerField(tag: number, layer: Layer, pbf: PbfReader): void {
  if (tag === 2) layer.features.push(pbf.readMessage(readFeatureField, { type: 0, tags: [], geometry: [] }));
  else if (tag === 3) layer.keys.push(pbf.readString());
  else if (tag === 4) layer.values.push(pbf.readMessage(readValueField, { value: "" as Value }).value);
  else if (tag === 5) layer.extent = pbf.readVarint();
}

function readFeatureField(tag: number, feature: Feature, pbf: PbfReader): void {
  if (tag === 2) pbf.readPackedVarint(feature.tags);
  else if (tag === 3) feature.type = pbf.readVarint();
  else if (tag === 4) pbf.readPackedVarint(feature.geometry);
}

function readValueField(tag: number, holder: { value: Value }, pbf: PbfReader): void {
  if (tag === 1) holder.value = pbf.readString();
  else if (tag === 2) holder.value = pbf.readFloat();
  else if (tag === 3) holder.value = pbf.readDouble();
  else if (tag === 4) holder.value = pbf.readVarint(true);
  else if (tag === 5) holder.value = pbf.readVarint();
  else if (tag === 6) holder.value = pbf.readSVarint();
  else if (tag === 7) holder.value = pbf.readBoolean();
}

function writeLayer(layer: Layer, pbf: PbfWriter): void {
  pbf.writeStringField(1, layer.name);
  for (const feature of layer.features) pbf.writeMessage(2, writeFeature, feature);
  for (const key of layer.keys) pbf.writeStringField(3, key);
  for (const value of layer.values) pbf.writeMessage(4, writeValue, value);
  pbf.writeVarintField(5, layer.extent);
  pbf.writeVarintField(15, 2);
}

function writeFeature(feature: Feature, pbf: PbfWriter): void {
  pbf.writePackedVarint(2, feature.tags);
  pbf.writeVarintField(3, feature.type);
  pbf.writePackedVarint(4, feature.geometry);
}

function writeValue(value: Value, pbf: PbfWriter): void {
  if (typeof value === "string") pbf.writeStringField(1, value);
  else if (typeof value === "boolean") pbf.writeBooleanField(7, value);
  else if (!Number.isSafeInteger(value) || value < -(2 ** 51)) pbf.writeDoubleField(3, value);
  else if (value < 0) pbf.writeSVarintField(6, value);
  else pbf.writeVarintField(5, value);
}
