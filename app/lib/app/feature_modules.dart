import 'package:fambrella/core/fb_build.dart';
import 'package:fambrella/features/auth/auth_module.dart';
import 'package:fambrella/features/calendar/calendar_module.dart';
import 'package:fambrella/features/chat/chat_module.dart';
import 'package:fambrella/features/checkins/checkins_module.dart';
import 'package:fambrella/features/family/family_module.dart';
import 'package:fambrella/features/feed/feed_module.dart';
import 'package:fambrella/features/health/health_module.dart';
import 'package:fambrella/features/history/history_module.dart';
import 'package:fambrella/features/home/home_module.dart';
import 'package:fambrella/features/licence/licence_module.dart';
import 'package:fambrella/features/lists/lists_module.dart';
import 'package:fambrella/features/meds/meds_module.dart';
import 'package:fambrella/features/mood/mood_module.dart';
import 'package:fambrella/features/onboarding/onboarding_module.dart';
import 'package:fambrella/features/places/places_module.dart';
import 'package:fambrella/features/protection/protection_module.dart';
import 'package:fambrella/features/safety/safety_module.dart';
import 'package:fambrella/features/settings/settings_module.dart';
import 'package:fambrella/features/sharing/sharing_module.dart';
import 'package:fambrella/features/simple/simple_module.dart';
import 'package:fambrella/features/siren/siren_module.dart';
import 'package:fambrella/features/sos/sos_module.dart';
import 'package:fambrella/features/timers/timers_module.dart';
import 'package:fambrella/features/today/today_module.dart';
import 'package:fambrella/features/trips/trips_module.dart';
import 'package:fambrella/modules/feature_module.dart';

/// Every feature, one line each. A feature changes only its own module.
final featureModules = <FeatureModule>[
  authModule,
  onboardingModule,
  homeModule,
  familyModule,
  sharingModule,
  historyModule,
  placesModule,
  tripsModule,
  sosModule,
  sirenModule,
  checkinsModule,
  timersModule,
  safetyModule,
  protectionModule,
  // Without health it still has the emergency card, see its module.
  healthModule,
  if (FbBuild.health) ...[medsModule, moodModule],
  chatModule,
  calendarModule,
  listsModule,
  todayModule,
  feedModule,
  simpleModule,
  if (FbBuild.billing) licenceModule,
  settingsModule,
];
