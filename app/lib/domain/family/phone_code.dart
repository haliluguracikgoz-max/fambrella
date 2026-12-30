import 'package:fambrella/core/l10n/phone_number.dart';
import 'package:fambrella/domain/family/family.dart';
import 'package:flutter/widgets.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

/// The country of the numbers that somebody types for this member without a "+". People
/// have their contacts where they live: it is the country of the member's own number,
/// then of mine, then of the first one in the family, then where this phone is set to.
final phoneCodeProvider = Provider.autoDispose.family<String?, String>((
  ref,
  memberId,
) {
  final family = ref.watch(familyNowProvider);
  final known = [
    family?.member(memberId)?.phone,
    family?.me.phone,
    ...?family?.others.map((member) => member.phone),
  ].nonNulls.firstOrNull;
  return known == null
      ? countryCodeOf(
          WidgetsBinding.instance.platformDispatcher.locale.countryCode,
        )
      : PhoneNumber.parse(known).countryCode;
});
