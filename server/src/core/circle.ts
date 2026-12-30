import { createHmac } from 'node:crypto';
import type { ApproximatePosition } from '../db/schema/index.ts';
import type { Point } from './shapes.ts';

/**
 * Where somebody is, approximately: the middle of a square of a fixed grid.
 *
 * What keeps the true point from being worked out:
 * - The answer depends only on the square, so asking often gives the same answer and averaging gives nothing.
 * - The grid is shifted by a secret of the person. It is the same for everybody who looks, so comparing two phones,
 *   or two families, gives nothing either.
 * - The circle stays until the person is 100 to 300 m outside the square. How far is secret and different at every
 *   edge, so somebody who lives at an edge does not make it flicker, and a move does not mean "exactly on the line".
 * - It moves at most once in five minutes, and the time that is shown is rounded down to those steps.
 */
const SIZE_M = 1500;
const MARGIN_M = { least: 100, most: 300 };
/** Reaches the corner of the square plus the largest margin, so the person is always inside the circle. */
export const RADIUS_M = 1500;
export const STEP_MS = 5 * 60_000;

const METRES_PER_DEGREE = 111_320;

export type Circle = Omit<ApproximatePosition, 'userId'>;

interface Cell {
  row: number;
  column: number;
}

function createGrid(secret: string) {
  const fraction = (label: string) =>
    createHmac('sha256', secret).update(label).digest().readUIntBE(0, 6) / 2 ** 48;
  const shift = { row: fraction('row'), column: fraction('column') };

  const northOf = (row: number) => (row + 0.5 - shift.row) * SIZE_M;
  const eastOf = (column: number) => (column + 0.5 - shift.column) * SIZE_M;
  const latOf = (row: number) => Math.max(-90, Math.min(90, northOf(row) / METRES_PER_DEGREE));
  /**
   * How long a degree of longitude is depends on the latitude. It must be the latitude of the row, never of the
   * person: otherwise the middle of the square would change with every step north and give the latitude away.
   */
  const degreeOf = (row: number) =>
    METRES_PER_DEGREE * Math.max(0.01, Math.cos((latOf(row) * Math.PI) / 180));

  const margin = ({ row, column }: Cell, side: string) =>
    MARGIN_M.least + (MARGIN_M.most - MARGIN_M.least) * fraction(`${row}:${column}:${side}`);

  return {
    cellOf(point: Point): Cell {
      const row = Math.floor((point.lat * METRES_PER_DEGREE) / SIZE_M + shift.row);
      return { row, column: Math.floor((point.lng * degreeOf(row)) / SIZE_M + shift.column) };
    },
    middleOf: ({ row, column }: Cell): Point => ({
      lat: Number(latOf(row).toFixed(5)),
      lng: Number((eastOf(column) / degreeOf(row)).toFixed(5)),
    }),
    /** Whether the point is in the square or still in the margin around it. */
    holds(cell: Cell, point: Point): boolean {
      const north = point.lat * METRES_PER_DEGREE - northOf(cell.row);
      const east = point.lng * degreeOf(cell.row) - eastOf(cell.column);
      return (
        Math.abs(north) <= SIZE_M / 2 + margin(cell, north > 0 ? 'north' : 'south') &&
        Math.abs(east) <= SIZE_M / 2 + margin(cell, east > 0 ? 'east' : 'west')
      );
    },
  };
}

const stepOf = (at: Date) => Math.floor(at.getTime() / STEP_MS);

/** The circle after a new exact point. */
export function moveCircle(secret: string, circle: Circle | null, point: Point & { at: Date }): Circle {
  const grid = createGrid(secret);
  if (circle) {
    if (point.at <= circle.pointAt) return circle;
    if (grid.holds(circle, point)) return { ...circle, pointAt: point.at };
    if (stepOf(point.at) === stepOf(circle.pointAt)) return circle;
  }
  const cell = grid.cellOf(point);
  return { ...cell, ...grid.middleOf(cell), pointAt: point.at };
}

/** The only time a viewer gets with a circle. */
export const shownTime = (circle: Circle) => new Date(stepOf(circle.pointAt) * STEP_MS);
