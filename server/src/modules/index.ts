import type { FbModule } from '../core/ctx.ts';
import { auth } from './auth/index.ts';
import { calendar } from './calendar/index.ts';
import { chat } from './chat/index.ts';
import { checkins } from './checkins/index.ts';
import { dev } from './dev/index.ts';
import { device } from './device/index.ts';
import { families } from './families/index.ts';
import { feed } from './feed/index.ts';
import { health } from './health/index.ts';
import { history } from './history/index.ts';
import { invites } from './invites/index.ts';
import { licence } from './licence/index.ts';
import { lists } from './lists/index.ts';
import { me } from './me/index.ts';
import { media } from './media/index.ts';
import { meds } from './meds/index.ts';
import { mood } from './mood/index.ts';
import { notifications } from './notifications/index.ts';
import { places } from './places/index.ts';
import { reports } from './reports/index.ts';
import { review } from './review/index.ts';
import { safety } from './safety/index.ts';
import { sharing } from './sharing/index.ts';
import { sirens } from './sirens/index.ts';
import { sos } from './sos/index.ts';
import { timers } from './timers/index.ts';
import { today } from './today/index.ts';
import { trips } from './trips/index.ts';

/** Every module of the product. Nobody has to edit this list while features are being built. */
export const modules: FbModule[] = [
  auth,
  me,
  families,
  invites,
  device,
  feed,
  notifications,
  media,
  licence,
  today,
  sharing,
  history,
  places,
  trips,
  checkins,
  safety,
  timers,
  sos,
  sirens,
  meds,
  health,
  chat,
  reports,
  calendar,
  lists,
  mood,
  review,
  dev,
];
