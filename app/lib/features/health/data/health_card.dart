import 'package:fambrella/modules/modules.dart';
import 'package:flutter/foundation.dart';

/// The card of one person: what is true about their health, and two switches.
@immutable
class HealthCard {
  const HealthCard({
    this.bloodType,
    this.allergies = const [],
    this.conditions = const [],
    this.notes,
    this.birthDate,
    this.showsMedicines = true,
    this.isReadable = false,
    this.isWaiting = false,
    this.asked,
    this.medicines = const [],
    this.contacts,
  });

  factory HealthCard.fromJson(Json json) => HealthCard(
    bloodType: json.strOrNull('bloodType'),
    allergies: json.strings('allergies'),
    conditions: json.strings('conditions'),
    notes: json.strOrNull('notes'),
    birthDate: json.dayOrNull('birthDate'),
    showsMedicines: json.flag('includeMeds'),
    isReadable: json.flag('showOnLockScreen'),
    isWaiting: json.flag('waiting'),
    asked: json.objectOrNull('asked', Asked.fromJson),
    medicines: [
      for (final medicine in json.list('medicines', (json) => json))
        medicine.str('name'),
    ],
    contacts: json['contacts'] == null
        ? null
        : json.list('contacts', CardContact.fromJson),
  );

  /// "A+", "0-": the same letters in every language, see `bloodGroup`.
  final String? bloodType;
  final List<String> allergies;
  final List<String> conditions;
  final String? notes;
  final DateTime? birthDate;
  final bool showsMedicines;

  /// On the locked phone, without a code.
  final bool isReadable;

  /// Entered for somebody who has not agreed yet. Nobody else sees it.
  final bool isWaiting;

  /// On one's own card: somebody else has entered something, and we need a yes.
  final Asked? asked;

  /// The names of what the plan says today.
  final List<String> medicines;

  /// Whom it tells people to call. Null for whoever may not see it.
  final List<CardContact>? contacts;

  /// What a stranger reads of the medicines.
  List<String> get medicinesOnCard => showsMedicines ? medicines : const [];

  /// With one line changed. A null clears it.
  HealthCard change({
    String? Function()? bloodType,
    List<String>? allergies,
    List<String>? conditions,
    String? Function()? notes,
    DateTime? Function()? birthDate,
    bool? showsMedicines,
    bool? isReadable,
  }) => HealthCard(
    bloodType: bloodType == null ? this.bloodType : bloodType(),
    allergies: allergies ?? this.allergies,
    conditions: conditions ?? this.conditions,
    notes: notes == null ? this.notes : notes(),
    birthDate: birthDate == null ? this.birthDate : birthDate(),
    showsMedicines: showsMedicines ?? this.showsMedicines,
    isReadable: isReadable ?? this.isReadable,
    isWaiting: isWaiting,
    asked: asked,
    medicines: medicines,
    contacts: contacts,
  );

  /// What can be written down. The rest the server knows.
  Json toJson() => {
    'bloodType': bloodType,
    'allergies': allergies,
    'conditions': conditions,
    'notes': notes,
    'birthDate': birthDate == null ? null : dayToJson(birthDate!),
    'includeMeds': showsMedicines,
    'showOnLockScreen': isReadable,
  };
}

enum AskedWhat { medicine, card }

/// Who has entered something for me, and what kind of thing.
@immutable
class Asked {
  const Asked({required this.by, required this.what});

  factory Asked.fromJson(Json json) => Asked(
    by: json.str('by'),
    what: json.choice('what', AskedWhat.values, or: AskedWhat.card),
  );

  final String by;
  final AskedWhat what;
}

/// Somebody to call.
@immutable
class CardContact {
  const CardContact({
    required this.id,
    required this.name,
    required this.phone,
    required this.relation,
  });

  factory CardContact.fromJson(Json json) => CardContact(
    id: json.strOrNull('id'),
    name: json.str('name'),
    phone: json.str('phone'),
    relation: json.strOrNull('relation'),
  );

  /// Null for a close contact, who stands there as long as nobody was chosen.
  final String? id;
  final String name;
  final String phone;
  final String? relation;
}

/// Whole years.
int ageOn(DateTime day, {required DateTime born}) {
  final hadBirthday =
      day.month > born.month ||
      (day.month == born.month && day.day >= born.day);
  return day.year - born.year - (hadBirthday ? 0 : 1);
}
