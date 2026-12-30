import 'package:fambrella/core/api/cached_read.dart';
import 'package:fambrella/core/api/json.dart';
import 'package:fambrella/core/services.dart';
import 'package:fambrella/domain/family/family.dart';
import 'package:fambrella/domain/session/session.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

/// Who pays for a family, and for how long that goes on.
@immutable
class Plan {
  const Plan({required this.renews, this.buyerId});

  factory Plan.fromJson(Json json) =>
      Plan(renews: json.flag('renews'), buyerId: json.strOrNull('buyerId'));

  /// False once the buyer has cancelled. Fambrella Plus stays until what was paid is over.
  final bool renews;

  /// The member whose subscription it is. Null when nobody has bought anything.
  final String? buyerId;
}

/// The one of the family on screen.
final planProvider = cachedRead<Plan>(
  request: (ref) => ReadRequest('${ref.watch(familyPathProvider)}/plan'),
  decode: (json) => Plan.fromJson(json! as Json),
  refreshOn: const {'plan.changed'},
);

/// The families this person may buy something for: not those in which they are 13 to 17.
final familiesToPayForProvider = Provider<List<Membership>>((ref) {
  final session = ref.watch(sessionProvider);
  return [
    if (session case SignedIn(:final memberships?))
      for (final family in memberships)
        if (family.role != Role.child) family,
  ];
});

/// The family this person pays for, or null. There is never more than one, because
/// Google Play sells the same subscription only once to anybody. Throws an `ApiError`.
Future<({String familyId, Plan plan})?> findMyPlus(Ref ref) async {
  final api = ref.read(apiProvider);
  for (final family in ref.read(familiesToPayForProvider)) {
    final answer = await api.get('/families/${family.familyId}/plan');
    final plan = Plan.fromJson(answer! as Json);
    if (plan.buyerId == family.memberId) {
      return (familyId: family.familyId, plan: plan);
    }
  }
  return null;
}
