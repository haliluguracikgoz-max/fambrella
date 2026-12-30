import 'package:fambrella/core/api/cached_read.dart';
import 'package:fambrella/core/api/json.dart';
import 'package:fambrella/domain/family/family.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

/// Somebody outside the family who may be called and who gets an SOS by SMS.
@immutable
class EmergencyContact {
  const EmergencyContact({
    required this.id,
    required this.name,
    required this.phone,
    this.relation,
  });

  factory EmergencyContact.fromJson(Json json) => EmergencyContact(
    id: json.str('id'),
    name: json.str('name'),
    phone: json.str('phone'),
    relation: json.strOrNull('relation'),
  );

  final String id;
  final String name;

  /// International, `+905550000001`.
  final String phone;
  final String? relation;

  Json toJson() => {
    'id': id,
    'name': name,
    'phone': phone,
    'relation': relation,
  };
}

/// The emergency contacts of one member, in the order in which they are called.
final emergencyContactsProvider = cachedReadBy<List<EmergencyContact>, String>(
  request: (ref, memberId) => ReadRequest(
    '${ref.watch(familyPathProvider)}/members/$memberId/emergency-contacts',
  ),
  decode: (json) => readList(json, EmergencyContact.fromJson),
  refreshOn: const {'member.changed'},
);

/// One's own, or null while nothing is known about them.
final myEmergencyContactsProvider =
    Provider.autoDispose<List<EmergencyContact>?>((ref) {
      final me = ref.watch(meProvider.select((me) => me?.id));
      if (me == null) return null;
      return ref.watch(emergencyContactsProvider(me)).valueOrNull?.value;
    });
