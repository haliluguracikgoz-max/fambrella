/// What every feature may use: who is signed in, the family, who sees whom, places.
library;

import 'package:fambrella/core/services.dart';
import 'package:fambrella/domain/session/session.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

export 'package:fambrella/core/api/api_error.dart';
export 'package:fambrella/core/api/cached_read.dart';
export 'package:fambrella/core/api/json.dart';
export 'package:fambrella/core/day.dart';
export 'package:fambrella/core/last_touch.dart';
export 'package:fambrella/core/services.dart';
export 'package:fambrella/domain/checkins/checkin.dart';
export 'package:fambrella/domain/checkins/checkins.dart';
export 'package:fambrella/domain/family/emergency_contact_sheet.dart';
export 'package:fambrella/domain/family/emergency_contacts.dart';
export 'package:fambrella/domain/family/family.dart';
export 'package:fambrella/domain/family/invitation.dart';
export 'package:fambrella/domain/family/invites.dart';
export 'package:fambrella/domain/family/member_ui.dart';
export 'package:fambrella/domain/family/person_words.dart';
export 'package:fambrella/domain/family/phone_code.dart';
export 'package:fambrella/domain/family/visibility.dart';
export 'package:fambrella/domain/history/day_words.dart';
export 'package:fambrella/domain/history/history.dart';
export 'package:fambrella/domain/licence/licence.dart';
export 'package:fambrella/domain/places/place_ui.dart';
export 'package:fambrella/domain/places/place_words.dart';
export 'package:fambrella/domain/places/places.dart';
export 'package:fambrella/domain/safety/my_timers.dart';
export 'package:fambrella/domain/safety/safety_settings.dart';
export 'package:fambrella/domain/safety/timer.dart';
export 'package:fambrella/domain/session/devices.dart';
export 'package:fambrella/domain/session/session.dart';
export 'package:fambrella/domain/sharing/locations.dart';
export 'package:fambrella/domain/sharing/sending.dart';
export 'package:fambrella/domain/sharing/share_switch.dart';
export 'package:fambrella/domain/sharing/share_words.dart';
export 'package:fambrella/domain/sharing/shares.dart';

/// Connects the shared machinery with the session.
final domainOverrides = <Override>[
  tokenSourceProvider.overrideWith(SessionTokens.new),
  accountKeyProvider.overrideWith((ref) => ref.watch(userProvider)?.id),
];
