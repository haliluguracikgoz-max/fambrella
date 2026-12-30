import 'package:fambrella/domain/family/family.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

/// Who is lit at home: the id of a member, or null while the map shows everybody. Only
/// home writes it. A feature asks for it when it draws or says something about this
/// person alone, like the way of a trip.
final litMemberProvider = NotifierProvider<LitMember, String?>(LitMember.new);

class LitMember extends Notifier<String?> {
  @override
  String? build() {
    // Another account or another family begins with everybody. When the app starts with
    // the address of a person, the family comes after them.
    ref.listen(activeFamilyProvider, (before, now) {
      if (before != null && before != now) state = null;
    });
    return null;
  }

  void light(String? memberId) => state = memberId;
}
